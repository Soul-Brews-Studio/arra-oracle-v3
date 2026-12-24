/**
 * A very small DOM, for the tests that need a component's effects and handlers to run (bun has none, and a server render runs
 * neither). Import it FIRST after `./mode-kit`. It holds what React's client renderer touches: nodes, text and attributes.
 * A handler is called from the props React keeps on the node (`press`).
 */
import { act, createElement, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';

type Fake = Record<string, any>;
const nothing = () => {};

function node(nodeType: number, nodeName: string, document: Fake): Fake {
  const self: Fake = {
    nodeType, nodeName, tagName: nodeName, ownerDocument: document, parentNode: null, childNodes: [] as Fake[], nodeValue: '',
    namespaceURI: 'http://www.w3.org/1999/xhtml', dataset: {}, style: { setProperty: nothing },
    addEventListener: nothing, removeEventListener: nothing, setAttribute: nothing, removeAttribute: nothing, focus() { document.activeElement = self; }, click: nothing,
    appendChild(child: Fake) { return self.insertBefore(child, null); },
    insertBefore(child: Fake, before: Fake | null) {
      child.parentNode?.removeChild(child);
      self.childNodes.splice(before ? self.childNodes.indexOf(before) : self.childNodes.length, 0, child);
      child.parentNode = self;
      return child;
    },
    removeChild(child: Fake) { self.childNodes.splice(self.childNodes.indexOf(child), 1); child.parentNode = null; return child; },
    remove() { self.parentNode?.removeChild(self); },
    get children() { return self.childNodes.filter((child: Fake) => child.nodeType === 1); },
    get options() { return self.children; }, // of a <select>
    get firstChild() { return self.childNodes[0] ?? null; },
    get textContent(): string { return nodeType === 3 ? self.nodeValue : self.childNodes.map((child: Fake) => child.textContent).join(''); },
    set textContent(value: string) { self.childNodes.length = 0; if (value) self.appendChild(document.createTextNode(value)); },
  };
  return self;
}

const g = globalThis as Fake;
const document: Fake = node(9, '#document', null as never);
Object.assign(document, {
  documentElement: g.document.documentElement, activeElement: null,
  createElement: (tag: string) => node(1, tag.toUpperCase(), document),
  createElementNS: (_ns: string, tag: string) => node(1, tag, document),
  createTextNode: (text: string) => Object.assign(node(3, '#text', document), { nodeValue: text }),
  createComment: () => node(8, '#comment', document),
  getElementById: () => null, querySelector: () => null,
});
document.body = document.createElement('body');
g.document = document;
g.window = Object.assign(g.window ?? {}, { document, HTMLIFrameElement: class {}, addEventListener: nothing, removeEventListener: nothing });
g.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import('react-dom/client');

const all = (from: Fake): Fake[] => [from, ...from.childNodes.flatMap(all)];
const props = (el: Fake): Fake => el[Object.keys(el).find((key) => key.startsWith('__reactProps'))!] ?? {};
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)));
async function pressIn(from: Fake, words: string) {
  const button = all(from).find((el) => el.nodeName === 'BUTTON' && el.textContent === words);
  if (!button) throw new Error(`no button "${words}"`);
  await act(async () => { props(button).onClick({ preventDefault: nothing }); });
  await settle();
}

/** What a page draws beside itself, into the body: the kit's dialogs. */
export const dialog = { text: () => document.body.textContent as string, press: (words: string) => pressIn(document.body, words) };

/** Renders inside a router and lets the effects and their fetches finish. */
export async function mount(element: ReactNode, at = '/') {
  const container = document.createElement('div');
  const root = createRoot(container as never);
  await act(async () => { root.render(createElement(MemoryRouter, { initialEntries: [at] }, element)); });
  await settle();
  return {
    text: () => container.textContent as string,
    /** What stands in the first field. */
    value: () => props(all(container).find((el) => el.nodeName === 'INPUT')!).value as string,
    /** Calls the onClick of the button with these words. */
    press: (words: string) => pressIn(container, words),
    /** Types into the first field and sends its form. */
    send: async (value: string) => {
      const first = (name: string) => all(container).find((el) => el.nodeName === name)!;
      await act(async () => { props(first('INPUT')).onChange({ target: { value }, currentTarget: { value } }); });
      await act(async () => { props(first('FORM')).onSubmit({ preventDefault: nothing }); });
      await settle();
    },
    unmount: () => act(async () => root.unmount()),
  };
}
