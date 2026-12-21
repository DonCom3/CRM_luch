import { defineRailway, project, service } from "railway/iac";

export default defineRailway(() => {
  const web = service("web", {
    build: "npm test",
    start: "DATA_DIR=/tmp/crm-data COOKIE_SECURE=0 node server.js",
    healthcheck: "/api/health",
  });
  return project("luch-crm-security-test", { resources: [web] });
});
