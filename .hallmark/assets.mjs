import sharp from '/tmp/gurukrupa-review/design-krEiMd/tools/node_modules/sharp/dist/index.cjs';
import {copyFileSync, mkdirSync} from 'node:fs';
const input='/Users/saiineeli/.cursor/projects/Users-saiineeli-Library-CloudStorage-GoogleDrive-nanu71868-gmail-com-My-Drive-Bakery-Saas/assets/gurukrupa-';
const target='public/counter';
mkdirSync(target,{recursive:true});
for (const [family,file] of [['fraunces','latin-full'],['hanken-grotesk','latin-wght'],['noto-sans-telugu','telugu-wght']]){
  const dir = `/tmp/gurukrupa-review/hallmark/node_modules/@fontsource-variable/${family}`;
  copyFileSync(`${dir}/files/${family}-${file}-normal.woff2`,`public/fonts/${family}.woff2`);
  copyFileSync(`${dir}/LICENSE`,`public/fonts/${family}-OFL.txt`);
}
const shots = [
  ['cake-plates',['red_velvet_cake','black_forest_cake','chocolate_cake','red_velvet_pastry']],
  ['counter-plates',['paneer_puff','milk_bread_buns','osmania_karachi_biscuits','berry_purple_cake']],
];
for(const [name,keys] of shots){
  const image=sharp(input+name+'.jpg');
  const {width,height} = await image.metadata();
  console.log(name,width,height);
  for(const [index,key] of keys.entries()){
    const w=Math.floor(width/2),h=Math.floor(height/2);
    await image.clone().extract({left:index%2*w+4,top:Math.floor(index/2)*h+4,width:w-8,height:h-8}).webp({quality:90}).toFile(`${target}/${key}.webp`);
  }
}
const image=sharp(input+'first-cut.jpg');
const {width,height} = await image.metadata();
const path=`M517 295L523 287L535 282L577 266L578 239L573 211L580 169L573 127L579 104L596 97L614 75L641 77L648 57L669 61L677 44L701 54L741 54L756 40L776 50L808 32L815 40L837 45L849 55L869 56L890 79L895 107L902 129L902 202L935 212L951 200L985 176L1026 164L1026 221L998 228L980 257L978 272L965 284L925 291L888 293L877 304L845 301L804 298L769 298L730 301L638 302L558 304L524 301Z`;
const mask=await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1024 576"><path d="${path}" fill="white" stroke="white" stroke-width="16" stroke-linejoin="round"/></svg>`)).extractChannel('alpha').raw().toBuffer();
const picture=await image.clone().removeAlpha().raw().toBuffer();
const under=Buffer.from(picture);
const alpha=await sharp(mask,{raw:{width,height,channels:1}}).blur(3).greyscale().raw().toBuffer();
for(let y=0;y<height;y++){
  for(let x=0;x<width;x++){
    const n=(y*width+x);
    if(!mask[n])continue;
    const source=(width*y+Math.round(493*width/1024)-(x%Math.round(160*width/1024)))*3;
    for(let j=0;j<3;j++)under[3*n+j]=picture[source+j];
  }
}
// Diffuse the edge of the original backdrop into the space behind the moving slice.
for(let step=128;step;step>>=1){
  for(let iteration=0;iteration<13;iteration++){
    for(let y=0;y<height;y++){
      for(let x=0;x<width;x++){
        const n=y*width+x;
        if(!mask[n])continue;
        for(let j=0;j<3;j++){
          const p=n*3+j;
          under[p]=Math.round((under[p-step*3]+under[x+step<width?p+step*3:p]+under[y>=step?p-step*width*3:p]+under[p+step*width*3])/4);
        }
      }
    }
  }
}
const backdrop=await sharp(under,{raw:{width,height,channels:3}}).webp({quality:94}).toFile(target+'/first-cut.webp');
const lift=await sharp(picture,{raw:{width,height,channels:3}}).joinChannel(alpha,{raw:{width,height,channels:1}}).webp({quality:96}).toFile(target+'/slice.webp');
console.log(backdrop,lift);
