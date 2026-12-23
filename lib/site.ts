export const REPOSITORY = "https://github.com/marceloaugusto95/confere";
export const AUTHOR = {
  name: "Marcelo Augusto Fries",
  url: "https://marceloaugustofries.vercel.app",
} as const;

/** Where the deployed site lives. Only used in the preview cards of shared links. */
export const SITE_URL = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "localhost:3000"}`;
