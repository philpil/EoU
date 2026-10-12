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
region.value = 'all'; filters.elements = { search, category: region };
const cards = ['art', 'development', 'studio', 'development'].map(category => new Element({}, { category, search: category === 'art' ? 'kinari first look' : category + ' world' }));
const links = [0, 1].map(index => { const link = new Element({}, { caption: `Art ${index}` }); link.href = `image-${index}.png`; link.children.img = { alt: `Alt ${index}` }; return link; });
const dialog = new Element(), image = new Element(), caption = new Element(), original = new Element(), close = new Element(), prev = new Element(), next = new Element();
Object.assign(dialog.children, { img: image, '#lightbox-caption': caption, '[data-lightbox-original]': original, '.lightbox-close': close, '[data-lightbox-prev]': prev, '[data-lightbox-next]': next });
dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; dialog.emit('close'); }; dialog.getBoundingClientRect = () => ({ left: 10, right: 100, top: 10, bottom: 100 });
const document = new Element(); document.body = new Element(); document.documentElement = new Element();
const single = { '.site-header': header, '.menu-toggle': toggle, '#primary-nav': nav, '[data-news-filters]': filters, '[data-news-count]': count, '[data-news-empty]': empty, '.lightbox': dialog };
const multiple = { '[data-news-grid] [data-category]': cards, '[data-lightbox]': links };
document.querySelector = selector => single[selector] || null;
document.querySelectorAll = selector => multiple[selector] || [];
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../flat/assets/js/site.js'), 'utf8'), { document, window: { matchMedia: () => ({ addEventListener() {} }) } });
toggle.emit('click'); assert.equal(toggle.getAttribute('aria-expanded'), 'true');
document.emit('keydown', { key: 'Escape' }); assert.equal(toggle.getAttribute('aria-expanded'), 'false'); assert.equal(toggle.focused, true);
search.value = 'kinari'; search.emit('input'); assert.equal(cards.filter(card => !card.hidden).length, 1); assert.equal(count.textContent, '1 note');
region.value = 'development'; region.emit('change'); assert.equal(cards.filter(card => !card.hidden).length, 0); assert.equal(empty.hidden, false);
filters.emit('reset'); assert.equal(cards.filter(card => !card.hidden).length, 4); assert.equal(empty.hidden, true);
links[0].emit('click'); assert.equal(dialog.open, true); assert.equal(image.src, 'image-0.png'); assert.equal(image.alt, 'Alt 0');
next.emit('click'); assert.equal(image.src, 'image-1.png');
dialog.emit('keydown', { key: 'ArrowRight' }); assert.equal(image.src, 'image-0.png');
assert.equal(original.href, 'image-0.png'); close.emit('click'); assert.equal(dialog.open, false); assert.equal(document.body.classes.has('lightbox-open'), false); assert.equal(links[0].focused, true);
console.log('PASS: menu, Escape/focus, news search, combined category filters, empty/reset states and lightbox navigation.');
