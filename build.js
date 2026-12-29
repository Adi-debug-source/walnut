/* Packs Walnut.html, js/, img/, font/ and the records in demo/samples into one file that needs nothing beside it:
       node build.js            writes index.html here
       node build.js <file>     writes it somewhere else */
const fs = require('node:fs');
const path = require('node:path');

const read = (file, how) => fs.readFileSync(path.join(__dirname, file), how);
const picture = (file) => 'data:image/webp;base64,' + read(file, 'base64');

const samples = fs.readdirSync(path.join(__dirname, 'demo/samples'), { recursive: true }).filter((file) => file.endsWith('.mp3')).sort();

const page = read('Walnut.html', 'utf8')
  .replace(/<script src="(js\/[\w-]+\.js)"><\/script>/g, (_, file) => '<script>\n' + read(file, 'utf8') + '</script>')
  .replace(/url\((img\/[\w-]+\.webp)\)/g, (_, file) => 'url(' + picture(file) + ')')
  .replace(/url\((font\/[\w-]+\.ttf)\)/g, (_, file) => 'url(data:font/ttf;base64,' + read(file, 'base64') + ')')
  .replace(/src="(img\/[\w-]+\.webp)"/g, (_, file) => 'src="' + picture(file) + '"')
  .replace('</body>', () => samples.map((file) => '<script type="text/plain" data-sample="' + file + '">' + read('demo/samples/' + file, 'base64') + '</script>\n').join('') + '</body>');

const left = page.match(/(?:src="|url\()(?:js|img|font)\/[^")]*/g);
if (left) throw new Error('still outside the file: ' + left.join(' '));

const out = process.argv[2] || path.join(__dirname, 'index.html');
fs.writeFileSync(out, page);
console.log(out + ', ' + (page.length / 1048576).toFixed(1) + ' MB');
