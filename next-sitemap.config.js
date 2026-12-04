const isGithubPages = process.env.GITHUB_ACTIONS === "true";

/** @type {import('next-sitemap').IConfig} */
module.exports = {
  siteUrl: isGithubPages
    ? "https://mightycgm.github.io/Xeroc-Utility"
    : process.env.SITE_URL || "https://xeroc-utility.workers.dev",
  generateRobotsTxt: true,
  outDir: "./out",
  robotsTxtOptions: {
    policies: [
      { userAgent: "*", allow: "/" },
    ],
  },
};
