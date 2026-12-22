import 'react';

// Lets <model-viewer> be used in TSX with kebab-case attributes.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        [attr: string]: unknown;
      };
    }
  }
}
