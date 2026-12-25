from PIL import Image,ImageOps
import sys,io
im=Image.open(io.BytesIO(sys.stdin.buffer.read()),formats=['JPEG','PNG','WEBP'])
if im.width*im.height>16000000: raise ValueError()
im.thumbnail((1600,1600))
im=ImageOps.exif_transpose(im).convert('RGB')
im.info.clear()
im.save(sys.stdout.buffer,'JPEG',quality=84)
