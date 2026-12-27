/**
 * Every address outside the app that the app itself shows. Leave one empty and
 * its row disappears. Dean has to confirm these before a release: see
 * docs/store-review.md.
 */
export const LINKS = {
  website: "https://slim.email",
  whatsNew: "https://slim.email/changelog/",
  privacy: "https://slim.email/privacy/",
  terms: "https://slim.email/terms/",
  sourceCode: "https://github.com/DeanOpen/slim-email",
  reportProblem: "https://github.com/DeanOpen/slim-email/issues/new",
} as const satisfies Record<string, string>;

/** Where questions and reported AI answers go. Nothing is ever sent there by itself. */
export const SUPPORT_EMAIL: string = "hello@deanoss.com";
