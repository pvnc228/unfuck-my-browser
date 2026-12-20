"""Draw the UMB tab mark and the small store tile on Windows with Pillow."""
from PIL import Image, ImageDraw, ImageFont

mark = Image.new("RGBA", (512, 512))
pen = ImageDraw.Draw(mark)
pen.rounded_rectangle((64, 64, 447, 447), 92, "#0b57d0")
pen.rounded_rectangle((140, 136, 371, 370), 84, "white")
pen.rectangle((140, 136, 371, 246), "white")
pen.rounded_rectangle((198, 102, 313, 312), 52, "#0b57d0")
pen.rectangle((198, 98, 313, 212), "#0b57d0")
pen.rectangle((308, 136, 371, 185), "#a5e9d4")
mark.resize((128, 128), Image.Resampling.LANCZOS).save("extension/icon.png")

tile = Image.new("RGB", (880, 560), "#eff5ff")
logo = mark.resize((216, 216), Image.Resampling.LANCZOS)
tile.paste(logo, (34, 20), logo)
pen = ImageDraw.Draw(tile)
pen.text((254, 55), "UMB", "#0b57d0", ImageFont.truetype("segoeuib.ttf", 96))
pen.text((64, 245), "Unfuck My Browser", "#14294c", ImageFont.truetype("segoeuib.ttf", 78))
pen.text((68, 382), "Tab recovery and typing help in Chrome", "#314b71",
         ImageFont.truetype("segoeui.ttf", 40))
tile.resize((440, 280), Image.Resampling.LANCZOS).save("docs/store-tile.png")
