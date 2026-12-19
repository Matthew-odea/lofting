// <lofting-copy for="example-id">: a Copy to Figma button. Importing 'lofting-button' defines the element.
export declare class LoftingCopy extends HTMLElement {
  copy(): Promise<void>;
}

declare global {
  interface HTMLElementTagNameMap {
    'lofting-copy': LoftingCopy;
  }
}

type LoftingCopyAttributes = { for?: string; name?: string; class?: string; className?: string; style?: unknown; children?: unknown };

// So <lofting-copy for="..."> type-checks in React's JSX.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'lofting-copy': LoftingCopyAttributes;
    }
  }
}
