// Gera index.html (arquivo único, motor embutido, instalável como app)
const fs = require('fs'), path = require('path');
let html = fs.readFileSync(path.join(__dirname, 'src/index.src.html'), 'utf8');
const eng = fs.readFileSync(path.join(__dirname, 'engine.js'), 'utf8');
const rdr = fs.readFileSync(path.join(__dirname, 'reader.js'), 'utf8');
if (rdr.includes('</script')) throw new Error('</script no leitor');
if (eng.includes('</script')) throw new Error('</script no motor');
html = html.replace('/*__ENGINE__*/', () => eng).replace('/*__READER__*/', () => rdr)
  .replace('</title>', '</title>\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="icon-192.png">\n<link rel="apple-touch-icon" href="icon-192.png">')
  .replace('</body>', "<script>try{if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(function(){})}catch(e){}</script>\n</body>");
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('index.html', html.length, 'bytes');
