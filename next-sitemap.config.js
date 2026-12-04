const isCfPages = process.env.CF_PAGES === "1";

/** @type {import('next-sitemap').IConfig} */
module.exports = {
  siteUrl: isCfPages
    ? process.env.CF_PAGES_URL || "https://xeroc-utility.pages.dev"
    : "https://mightycgm.github.io/Xeroc-Utility",
  generateRobotsTxt: true,
  outDir: "./out",
  robotsTxtOptions: {
    policies: [
      { userAgent: "*", allow: "/" },
    ],
  },
};
