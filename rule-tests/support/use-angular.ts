// Per-version settings for the migrated (Angular) app. Imported before the shared config.
// Adjust the port to wherever the Angular dev server runs (archaeology/migration/stack.json: 4200).
// "localhost", not 127.0.0.1: ng serve may listen on IPv6 only ([::1]:4200).
process.env.BASE_URL ??= "http://localhost:4200";
process.env.APP_ADAPTER ??= "angular";
process.env.CI ??= "true";
