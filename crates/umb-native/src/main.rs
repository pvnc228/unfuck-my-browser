#[cfg(windows)]
mod host {
    use std::env;
    use std::fs;
    use std::io::{self, Read, Write};
    use std::path::Path;

    use base64::Engine;
    use base64::engine::general_purpose::STANDARD;
    use serde::{Deserialize, Serialize};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
    };
    use zeroize::Zeroize;

    const HOST_NAME: &str = "org.umb.vault";
    const HOST_MANIFEST: &str = "org.umb.vault.json";
    const MAX_FRAME_BYTES: usize = 64 * 1024;
    const MAX_MANIFEST_BYTES: u64 = 64 * 1024;
    const MAX_CIPHERTEXT_BYTES: usize = 16 * 1024;
    const MAX_CIPHERTEXT_BASE64_BYTES: usize = MAX_CIPHERTEXT_BYTES.div_ceil(3) * 4;
    const KEY_BYTES: usize = 32;
    const DPAPI_ENTROPY: &[u8] = b"org.umb.vault.dpapi.v1\0";

    #[derive(Debug, PartialEq, Eq)]
    pub(super) enum HostError {
        Arguments,
        Origin,
        Manifest,
        Io,
        Frame,
        Request,
        Data,
        Crypto,
        Response,
    }

    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct HostManifest {
        name: String,
        description: String,
        path: String,
        r#type: String,
        allowed_origins: Vec<String>,
    }

    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Request {
        action: Action,
        data: String,
    }

    impl Drop for Request {
        fn drop(&mut self) {
            self.data.zeroize();
        }
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "lowercase")]
    enum Action {
        Protect,
        Unprotect,
    }

    #[derive(Serialize)]
    struct Response<'a> {
        data: &'a str,
    }

    struct OwnedDpapiBlob(CRYPT_INTEGER_BLOB);

    impl Drop for OwnedDpapiBlob {
        fn drop(&mut self) {
            if !self.0.pbData.is_null() {
                if self.0.cbData > 0 {
                    // SAFETY: DPAPI returned cbData bytes in this owned allocation.
                    unsafe {
                        self.0.pbData.write_bytes(0, self.0.cbData as usize);
                    }
                }
                // SAFETY: DPAPI allocated this buffer and LocalFree owns its release.
                unsafe {
                    LocalFree(self.0.pbData.cast());
                }
            }
        }
    }

    pub fn run() -> Result<(), HostError> {
        let origin = caller_origin()?;
        let executable = env::current_exe().map_err(|_| HostError::Io)?;
        authorize_origin(&origin, &executable)?;

        let stdin = io::stdin();
        let mut input = stdin.lock();
        let stdout = io::stdout();
        let mut output = stdout.lock();

        let Some(mut frame) = read_frame(&mut input)? else {
            return Err(HostError::Frame);
        };
        let result = handle_request(&frame);
        frame.zeroize();
        let mut response = result?;
        let write_result = write_frame(&mut output, &response);
        response.zeroize();
        write_result
    }

    fn caller_origin() -> Result<String, HostError> {
        let mut args = env::args_os().skip(1);
        let Some(origin) = args.next().and_then(|value| value.into_string().ok()) else {
            return Err(HostError::Arguments);
        };
        if !is_extension_origin(&origin) {
            return Err(HostError::Origin);
        }

        if let Some(parent_window) = args.next() {
            let Some(parent_window) = parent_window.to_str() else {
                return Err(HostError::Arguments);
            };
            let Some(handle) = parent_window.strip_prefix("--parent-window=") else {
                return Err(HostError::Arguments);
            };
            if handle.is_empty()
                || !handle.bytes().all(|byte| byte.is_ascii_digit())
                || handle.parse::<usize>().is_err()
                || args.next().is_some()
            {
                return Err(HostError::Arguments);
            }
        }

        Ok(origin)
    }

    fn authorize_origin(origin: &str, executable: &Path) -> Result<(), HostError> {
        if !is_extension_origin(origin) {
            return Err(HostError::Origin);
        }

        let parent = executable.parent().ok_or(HostError::Manifest)?;
        let manifest_path = parent.join(HOST_MANIFEST);
        let metadata = fs::metadata(&manifest_path).map_err(|_| HostError::Manifest)?;
        if metadata.len() > MAX_MANIFEST_BYTES {
            return Err(HostError::Manifest);
        }
        let bytes = fs::read(&manifest_path).map_err(|_| HostError::Manifest)?;
        if bytes.len() as u64 > MAX_MANIFEST_BYTES {
            return Err(HostError::Manifest);
        }
        let manifest: HostManifest =
            serde_json::from_slice(&bytes).map_err(|_| HostError::Manifest)?;
        verify_manifest(origin, executable, &manifest)
    }

    fn verify_manifest(
        origin: &str,
        executable: &Path,
        manifest: &HostManifest,
    ) -> Result<(), HostError> {
        if manifest.name != HOST_NAME
            || manifest.description.is_empty()
            || manifest.r#type != "stdio"
        {
            return Err(HostError::Manifest);
        }

        let manifest_executable = Path::new(&manifest.path);
        if !manifest_executable.is_absolute() || !same_path(executable, manifest_executable) {
            return Err(HostError::Manifest);
        }

        if manifest.allowed_origins.len() != 1
            || manifest
                .allowed_origins
                .iter()
                .any(|allowed_origin| !is_extension_origin(allowed_origin))
            || !manifest
                .allowed_origins
                .iter()
                .any(|allowed_origin| allowed_origin == origin)
        {
            return Err(HostError::Origin);
        }

        Ok(())
    }

    fn same_path(left: &Path, right: &Path) -> bool {
        let (Ok(left), Ok(right)) = (fs::canonicalize(left), fs::canonicalize(right)) else {
            return false;
        };
        left.to_string_lossy()
            .eq_ignore_ascii_case(&right.to_string_lossy())
    }

    fn is_extension_origin(origin: &str) -> bool {
        let Some(id) = origin
            .strip_prefix("chrome-extension://")
            .and_then(|value| value.strip_suffix('/'))
        else {
            return false;
        };
        id.len() == 32 && id.bytes().all(|byte| (b'a'..=b'p').contains(&byte))
    }

    fn read_frame<R: Read>(input: &mut R) -> Result<Option<Vec<u8>>, HostError> {
        let mut header = [0_u8; 4];
        let read = input.read(&mut header[..1]).map_err(|_| HostError::Io)?;
        if read == 0 {
            return Ok(None);
        }
        input
            .read_exact(&mut header[1..])
            .map_err(|_| HostError::Frame)?;
        let size = u32::from_le_bytes(header) as usize;
        if size == 0 || size > MAX_FRAME_BYTES {
            return Err(HostError::Frame);
        }
        let mut frame = vec![0_u8; size];
        input.read_exact(&mut frame).map_err(|_| HostError::Frame)?;
        Ok(Some(frame))
    }

    fn write_frame<W: Write>(output: &mut W, payload: &[u8]) -> Result<(), HostError> {
        let size = u32::try_from(payload.len()).map_err(|_| HostError::Response)?;
        if payload.is_empty() || payload.len() > MAX_FRAME_BYTES {
            return Err(HostError::Response);
        }
        output
            .write_all(&size.to_le_bytes())
            .and_then(|()| output.write_all(payload))
            .and_then(|()| output.flush())
            .map_err(|_| HostError::Io)
    }

    fn handle_request(frame: &[u8]) -> Result<Vec<u8>, HostError> {
        let request: Request = serde_json::from_slice(frame).map_err(|_| HostError::Request)?;
        let max_data_size = match request.action {
            Action::Protect => 44,
            Action::Unprotect => MAX_CIPHERTEXT_BASE64_BYTES,
        };
        if request.data.len() > max_data_size {
            return Err(HostError::Data);
        }

        let mut encoded_response = match request.action {
            Action::Protect => {
                let mut key = decode_canonical_base64(&request.data)?;
                let result = protect_key(&key);
                key.zeroize();
                result?
            }
            Action::Unprotect => {
                let mut ciphertext = decode_canonical_base64(&request.data)?;
                if ciphertext.is_empty() || ciphertext.len() > MAX_CIPHERTEXT_BYTES {
                    ciphertext.zeroize();
                    return Err(HostError::Data);
                }
                let result = unprotect_key(&ciphertext);
                ciphertext.zeroize();
                result?
            }
        };
        let response = Response {
            data: &encoded_response,
        };
        let mut json = serde_json::to_vec(&response).map_err(|_| HostError::Response)?;
        encoded_response.zeroize();
        if json.len() > MAX_FRAME_BYTES {
            json.zeroize();
            return Err(HostError::Response);
        }
        Ok(json)
    }

    fn decode_canonical_base64(value: &str) -> Result<Vec<u8>, HostError> {
        if value.is_empty() || !value.len().is_multiple_of(4) {
            return Err(HostError::Data);
        }
        let mut decoded = STANDARD.decode(value).map_err(|_| HostError::Data)?;
        if STANDARD.encode(&decoded) != value {
            decoded.zeroize();
            return Err(HostError::Data);
        }
        Ok(decoded)
    }

    fn protect_key(key: &[u8]) -> Result<String, HostError> {
        if key.len() != KEY_BYTES {
            return Err(HostError::Data);
        }
        let mut ciphertext = dpapi_protect(key)?;
        let encoded = STANDARD.encode(&ciphertext);
        ciphertext.zeroize();
        Ok(encoded)
    }

    fn unprotect_key(ciphertext: &[u8]) -> Result<String, HostError> {
        if ciphertext.is_empty() || ciphertext.len() > MAX_CIPHERTEXT_BYTES {
            return Err(HostError::Data);
        }
        let mut key = dpapi_unprotect(ciphertext)?;
        if key.len() != KEY_BYTES {
            key.zeroize();
            return Err(HostError::Data);
        }
        let encoded = STANDARD.encode(&key);
        key.zeroize();
        Ok(encoded)
    }

    fn dpapi_protect(plaintext: &[u8]) -> Result<Vec<u8>, HostError> {
        if plaintext.is_empty() || plaintext.len() > KEY_BYTES {
            return Err(HostError::Data);
        }
        let input = to_blob(plaintext)?;
        let entropy = to_blob(DPAPI_ENTROPY)?;
        let mut output = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: std::ptr::null_mut(),
        };
        // SAFETY: Input and entropy blobs reference live slices for this call. The output is
        // released by OwnedDpapiBlob, and UI is disabled explicitly.
        let succeeded = unsafe {
            CryptProtectData(
                &input,
                std::ptr::null(),
                &entropy,
                std::ptr::null(),
                std::ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if succeeded == 0 {
            return Err(HostError::Crypto);
        }
        copy_dpapi_output(output, MAX_CIPHERTEXT_BYTES)
    }

    fn dpapi_unprotect(ciphertext: &[u8]) -> Result<Vec<u8>, HostError> {
        if ciphertext.is_empty() || ciphertext.len() > MAX_CIPHERTEXT_BYTES {
            return Err(HostError::Data);
        }
        let input = to_blob(ciphertext)?;
        let entropy = to_blob(DPAPI_ENTROPY)?;
        let mut output = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: std::ptr::null_mut(),
        };
        // SAFETY: Input and entropy blobs reference live slices for this call. The output is
        // released by OwnedDpapiBlob, and UI is disabled explicitly.
        let succeeded = unsafe {
            CryptUnprotectData(
                &input,
                std::ptr::null_mut(),
                &entropy,
                std::ptr::null(),
                std::ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if succeeded == 0 {
            return Err(HostError::Crypto);
        }
        copy_dpapi_output(output, KEY_BYTES)
    }

    fn to_blob(bytes: &[u8]) -> Result<CRYPT_INTEGER_BLOB, HostError> {
        let length = u32::try_from(bytes.len()).map_err(|_| HostError::Data)?;
        Ok(CRYPT_INTEGER_BLOB {
            cbData: length,
            pbData: bytes.as_ptr().cast_mut(),
        })
    }

    fn copy_dpapi_output(
        output: CRYPT_INTEGER_BLOB,
        max_bytes: usize,
    ) -> Result<Vec<u8>, HostError> {
        let output = OwnedDpapiBlob(output);
        let length = output.0.cbData as usize;
        if length == 0 || length > max_bytes || output.0.pbData.is_null() {
            return Err(HostError::Crypto);
        }
        // SAFETY: DPAPI returned a non-null allocation containing cbData bytes. The wrapper
        // keeps the allocation alive until after the copy.
        let bytes = unsafe { std::slice::from_raw_parts(output.0.pbData, length) };
        Ok(bytes.to_vec())
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        fn manifest(path: &Path, origins: &[&str]) -> HostManifest {
            HostManifest {
                name: HOST_NAME.to_owned(),
                description: "UMB protected vault storage".to_owned(),
                path: path.to_string_lossy().into_owned(),
                r#type: "stdio".to_owned(),
                allowed_origins: origins.iter().map(|origin| (*origin).to_owned()).collect(),
            }
        }

        #[test]
        fn dpapi_round_trip_preserves_a_32_byte_key() {
            let key = [0x5a_u8; KEY_BYTES];
            let ciphertext = protect_key(&key).expect("DPAPI should protect a key");
            assert_ne!(ciphertext, STANDARD.encode(key));
            assert_eq!(
                unprotect_key(&STANDARD.decode(ciphertext).expect("base64 is valid")),
                Ok(STANDARD.encode(key))
            );
        }

        #[test]
        fn protect_rejects_non_32_byte_keys() {
            assert_eq!(protect_key(&[7_u8; KEY_BYTES - 1]), Err(HostError::Data));
            assert_eq!(protect_key(&[7_u8; KEY_BYTES + 1]), Err(HostError::Data));
        }

        #[test]
        fn unprotect_rejects_dpapi_plaintext_of_the_wrong_size() {
            let ciphertext = dpapi_protect(&[7_u8; KEY_BYTES - 1])
                .expect("test-only DPAPI payload can be created");
            assert_eq!(unprotect_key(&ciphertext), Err(HostError::Data));
        }

        #[test]
        fn unprotect_rejects_tampered_ciphertext() {
            let key = [0x2d_u8; KEY_BYTES];
            let mut ciphertext = dpapi_protect(&key).expect("DPAPI should protect a key");
            let last = ciphertext.len() - 1;
            ciphertext[last] ^= 0x80;
            assert!(unprotect_key(&ciphertext).is_err());
        }

        #[test]
        fn origin_must_match_an_exact_allowed_origin() {
            let executable = env::current_exe().expect("test executable path exists");
            let origin = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/";
            let allowed = manifest(&executable, &[origin]);
            assert_eq!(verify_manifest(origin, &executable, &allowed), Ok(()));
            assert_eq!(
                verify_manifest(
                    "chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/",
                    &executable,
                    &allowed,
                ),
                Err(HostError::Origin)
            );
            assert_eq!(
                verify_manifest(
                    "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/extra",
                    &executable,
                    &allowed,
                ),
                Err(HostError::Origin)
            );
        }

        #[test]
        fn chrome_origin_requires_a_canonical_extension_id() {
            assert!(is_extension_origin(
                "chrome-extension://apapapapapapapapapapapapapapapap/"
            ));
            assert!(!is_extension_origin(
                "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/"
            ));
            assert!(!is_extension_origin(
                "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaz/"
            ));
            assert!(!is_extension_origin(
                "chrome-extension://AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/"
            ));
        }

        #[test]
        fn manifest_rejects_origins_outside_the_chrome_extension_scheme() {
            let executable = env::current_exe().expect("test executable path exists");
            let origin = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/";
            let invalid = manifest(&executable, &[origin, "https://example.invalid/"]);
            assert_eq!(
                verify_manifest(origin, &executable, &invalid),
                Err(HostError::Origin)
            );
        }

        #[test]
        fn request_rejects_unknown_fields_and_noncanonical_base64() {
            assert_eq!(
                handle_request(br#"{"action":"protect","data":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","other":true}"#),
                Err(HostError::Request)
            );
            assert_eq!(
                handle_request(
                    br#"{"action":"protect","data":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}"#
                ),
                Err(HostError::Data)
            );
        }

        #[test]
        fn frame_reader_rejects_zero_oversize_and_truncated_frames() {
            assert_eq!(
                read_frame(&mut &0_u32.to_le_bytes()[..]),
                Err(HostError::Frame)
            );
            assert_eq!(
                read_frame(&mut &(MAX_FRAME_BYTES as u32 + 1).to_le_bytes()[..]),
                Err(HostError::Frame)
            );
            let mut truncated = 2_u32.to_le_bytes().to_vec();
            truncated.push(b'{');
            assert_eq!(read_frame(&mut truncated.as_slice()), Err(HostError::Frame));
        }
    }
}

#[cfg(windows)]
fn main() {
    if host::run().is_err() {
        std::process::exit(1);
    }
}

#[cfg(not(windows))]
fn main() {
    std::process::exit(1);
}
