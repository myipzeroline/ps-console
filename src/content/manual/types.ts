/** The back-office user guide (/manual): plain text, one file per language (th is the source). */

export interface ManualPage {
  /** anchor on the guide page */
  id: string;
  /** the page it explains (null: not a page of its own); also how the guide knows if the reader may open it */
  href: string | null;
  title: string;
  /** what the page is for, in a sentence or two */
  what: string;
  /** how to do its main jobs, in order */
  steps?: string[];
  /** what to watch out for */
  careful?: string[];
}

export interface ManualGroup {
  id: string;
  title: string;
  pages: ManualPage[];
}

export interface Manual {
  title: string;
  description: string;
  search: string;
  noResults: string;
  contents: string;
  open: string;
  noAccess: string;
  /** the switch that hides the pages the reader can't open */
  mineOnly: string;
  steps: string;
  careful: string;
  start: { id: string; title: string; items: { title: string; text: string }[] };
  daily: { id: string; title: string; intro: string; steps: string[] };
  groups: ManualGroup[];
  faq: { id: string; title: string; items: { q: string; a: string }[] };
}
