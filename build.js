/* Packs Walnut.html, js/ and img/ into one file that needs nothing beside it:
       node build.js            writes index.html here
       node build.js <file>     writes it somewhere else */
const fs = require('node:fs');
const path = require('node:path');

const read = (file, how) => fs.readFileSync(path.join(__dirname, file), how);
const picture = (file) => 'data:image/webp;base64,' + read(file, 'base64');

const page = read('Walnut.html', 'utf8')
  .replace(/<script src="(js\/[\w-]+\.js)"><\/script>/g, (_, file) => '<script>\n' + read(file, 'utf8') + '</script>')
  .replace(/url\((img\/[\w-]+\.webp)\)/g, (_, file) => 'url(' + picture(file) + ')')
  .replace(/src="(img\/[\w-]+\.webp)"/g, (_, file) => 'src="' + picture(file) + '"');

const left = page.match(/(?:src="|url\()(?:js|img)\/[^")]*/g);
if (left) throw new Error('still outside the file: ' + left.join(' '));

const out = process.argv[2] || path.join(__dirname, 'index.html');
fs.writeFileSync(out, page);
console.log(out + ', ' + (page.length / 1048576).toFixed(1) + ' MB');
