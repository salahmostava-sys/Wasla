from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import json,sys
root=Path('D:/Wasla')
source=root/'.design/system-audit/screenshots'
prefix=sys.argv[2] if len(sys.argv)>2 else 'pop-final'
checks=json.loads((root/f'.tmp/system-audit/{prefix}-coverage.json').read_text(encoding='utf-8-sig'))['checks']
font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',19)
mode=sys.argv[1] if len(sys.argv)>1 else '375'
def screenshot_for_mode(check, selected_mode):
    if selected_mode == 'dark':
        return check['darkScreenshot']
    matching = [state['screenshot'] for state in check['states'] if str(state['width']) == selected_mode]
    if not matching:
        raise ValueError(f"No screenshot for {check['id']} at width {selected_mode}")
    return matching[0]

files=[(c['id'],source/screenshot_for_mode(c, mode)) for c in checks if 'states' in c]
for start in range(0,len(files),6):
    tile_w=375 if mode in ['375','dark'] else 640
    tile_h=930 if mode in ['375','dark'] else 475
    sheet=Image.new('RGB',(tile_w*3,tile_h*2),'#dbeafe')
    draw=ImageDraw.Draw(sheet)
    for i,(label,path) in enumerate(files[start:start+6]):
        x=(i%3)*tile_w;y=(i//3)*tile_h
        draw.text((x+8,y+4),label,fill='black',font=font)
        im=Image.open(path).convert('RGB');im.thumbnail((tile_w,tile_h-30));sheet.paste(im,(x,y+30))
    sheet.save(source/f'contact-{prefix}-{mode}-{start//6+1}.jpg',quality=88)
print(len(files))
