import http from "node:http";

import fs from "node:fs";

import path from "node:path";

import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");

const port = Number(process.env.PORT || 4173);

const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".jpg": "image/jpeg",
    ".webp": "image/webp"
};

http.createServer((request, response) => {
    const url = new URL(request.url || "/", "https://example.invalid");
    let name = url.pathname;
    if (name === "/periodic-table") name = "/"; else if (name.startsWith("/periodic-table/")) name = name.slice("/periodic-table".length);
    if (name === "/") name = "/index.html";
    const file = path.resolve(root, "." + name);
    if (!file.startsWith(root + path.sep) || name.split("/").some(part => part.startsWith("."))) {
        response.writeHead(404);
        response.end("Not found");
        return;
    }
    fs.readFile(file, (error, data) => {
        if (error) {
            response.writeHead(404);
            response.end("Not found");
            return;
        }
        response.writeHead(200, {
            "Content-Type": types[path.extname(file)] || "application/octet-stream"
        });
        response.end(data);
    });
}).listen(port);