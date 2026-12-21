const sharp=require('sharp');
const art=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1000" viewBox="0 0 600 400">
<defs><linearGradient id="glass" x2="1" y2="1"><stop stop-color="#004b56"/><stop offset="1" stop-color="#09ab9c"/></linearGradient>
<linearGradient id="body"><stop stop-color="#abc1cb"/><stop offset=".5" stop-color="#eef4f6"/><stop offset="1" stop-color="#94adbb"/></linearGradient></defs>
<rect width="600" height="400" fill="#102533"/><ellipse cx="300" cy="346" rx="165" ry="15" fill="#071a25"/>
<rect x="182" y="80" width="236" height="244" rx="9" fill="url(#body)"/>
<rect x="196" y="95" width="208" height="210" fill="url(#glass)"/>
<rect x="171" y="45" width="258" height="70" rx="15" fill="url(#body)"/>
<rect x="173" y="299" width="254" height="47" rx="9" fill="url(#body)"/>
<path fill="#112839" d="M260 115h80l-12 28h-56zM217 280h166v19H217z"/>
<circle cx="400" cy="80" r="10" fill="#0b756c"/>
<path stroke="#ddafff" stroke-width="6" d="M300 143v131"/>
<path stroke="white" stroke-width="4" d="M300 143v131m-49-32 30 18m68-18-30 18m-40-35 9 19m33-19-9 19M260 274h80"/>
</svg>`);
(async()=>{for(const [dir,sizes] of Object.entries({'assets/images':{small:250,large:500,xlarge:1000},'drivers/laser/assets/images':{small:75,large:500}}))
 for(const [name,w] of Object.entries(sizes))await sharp(art).resize(w,dir.startsWith('drivers')?w:w*0.7).png().toFile(dir+'/'+name+'.png');})();

