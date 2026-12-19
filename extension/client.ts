export async function check(text: string): Promise<number> {
  const id = crypto.randomUUID();
  let timer: number | undefined;
  try {
    const response = await Promise.race([
      chrome.runtime.sendMessage({ type: "count", id, text }),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("timeout")), 5000);
      })
    ]);
    if (response?.id !== id || !Number.isInteger(response.count) ||
        response.count < 0 || response.count > text.length) throw new Error("invalid response");
    return response.count;
  } finally {
    clearTimeout(timer);
  }
}
