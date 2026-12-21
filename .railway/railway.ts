import { defineRailway, project, service } from "railway/iac";

export default defineRailway(() => {
  const web = service("web", {
    build: "npm install --ignore-scripts",
    start: "npm test && DATA_DIR=/tmp/crm-data COOKIE_SECURE=0 node server.js",
    healthcheck: "/api/health",
  });
  return project("luch-crm-security-test", { resources: [web] });
});
