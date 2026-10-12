const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
class Element {
  constructor(attributes = {}, dataset = {}) { this.attributes = attributes; this.dataset = dataset; this.listeners = {}; this.children = {}; this.hidden = false; this.value = ''; this.textContent = ''; this.classes = new Set(); this.classList = { add: value => this.classes.add(value), remove: value => this.classes.delete(value), contains: value => this.classes.has(value), toggle: (value, force) => force ? this.classes.add(value) : this.classes.delete(value) }; }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  emit(name, values = {}) { const event = { target: this, key: '', preventDefault() { this.prevented = true; }, ...values }; for (const listener of this.listeners[name] || []) listener(event); return event; }
  getAttribute(name) { return this.attributes[name]; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  querySelector(selector) { return this.children[selector] || null; }
  closest(selector) { if (selector === '[hidden]') return this.hidden || this.parent?.hidden ? this : null; return null; }
  contains(target) { return target === this || target === this.toggle; }
  focus() { this.focused = true; }
}
const header = new Element(), toggle = new Element({ 'aria-expanded': 'false' }), nav = new Element();
header.toggle = toggle;
const filters = new Element(), search = new Element(), region = new Element(), count = new Element(), empty = new Element();
region.value = 'all'; filters.elements = { search, region }; filters.children['[data-count]'] = count;
const cards = ['embercrag', 'azure-reach', 'greenhollow', 'stormvale', 'stonefall', 'frostmere', 'skyridge', 'duskmire'].map(name => new Element({}, { region: name, search: `${name} ${name === 'azure-reach' ? 'tide coastal' : 'other'}` }));
const buttons = ['all', 'world', 'kinari'].map(category => new Element({}, { galleryFilter: category }));
const gallery = ['world', 'kinari', 'world'].map(category => new Element({}, { category }));
const links = gallery.map((parent, index) => { const link = new Element({}, { caption: `Art ${index}` }); link.parent = parent; link.href = `image-${index}.png`; link.children.img = { alt: `Alt ${index}` }; return link; });
const dialog = new Element(), image = new Element(), caption = new Element(), original = new Element(), close = new Element(), prev = new Element(), next = new Element();
Object.assign(dialog.children, { img: image, '#lightbox-caption': caption, '[data-lightbox-original]': original, '.lightbox-close': close, '[data-lightbox-prev]': prev, '[data-lightbox-next]': next });
dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; dialog.emit('close'); }; dialog.getBoundingClientRect = () => ({ left: 10, right: 100, top: 10, bottom: 100 });
const document = new Element(); document.body = new Element(); document.documentElement = new Element();
const single = { '.site-header': header, '.menu-toggle': toggle, '#primary-nav': nav, '[data-kinari-filters]': filters, '[data-empty]': empty, '.lightbox': dialog };
const multiple = { '[data-region]': cards, '[data-gallery-filter]': buttons, '[data-category]': gallery, '[data-lightbox]': links };
document.querySelector = selector => single[selector] || null;
document.querySelectorAll = selector => multiple[selector] || [];
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../flat/assets/js/site.js'), 'utf8'), { document, window: { matchMedia: () => ({ addEventListener() {} }) } });
toggle.emit('click'); assert.equal(toggle.getAttribute('aria-expanded'), 'true');
document.emit('keydown', { key: 'Escape' }); assert.equal(toggle.getAttribute('aria-expanded'), 'false'); assert.equal(toggle.focused, true);
search.value = 'tide'; search.emit('input'); assert.equal(cards.filter(card => !card.hidden).length, 1); assert.equal(count.textContent, '1 regional roster');
region.value = 'embercrag'; region.emit('change'); assert.equal(cards.filter(card => !card.hidden).length, 0); assert.equal(empty.hidden, false);
search.value = ''; region.value = 'all'; region.emit('change'); assert.equal(cards.filter(card => !card.hidden).length, 8); assert.equal(empty.hidden, true);
buttons[1].emit('click'); assert.equal(gallery[1].hidden, true); assert.equal(buttons[1].getAttribute('aria-pressed'), 'true');
links[0].emit('click'); assert.equal(dialog.open, true); assert.equal(image.src, 'image-0.png'); assert.equal(image.alt, 'Alt 0');
next.emit('click'); assert.equal(image.src, 'image-2.png');
dialog.emit('keydown', { key: 'ArrowRight' }); assert.equal(image.src, 'image-0.png');
assert.equal(original.href, 'image-0.png'); close.emit('click'); assert.equal(dialog.open, false); assert.equal(document.body.classes.has('lightbox-open'), false); assert.equal(links[0].focused, true);
console.log('PASS: menu, Escape/focus, roster search, combined filters, empty/reset states, gallery filters and lightbox navigation.');
