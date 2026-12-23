import project from "../../package.json" with { type: "json" };
import { parseArgs } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import { basename, parse } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const help = `Bibliotheca ${project.version}
  serve [--port 3000] [--host 127.0.0.1] [--data-dir ./data]
  list [--search TEXT]
  publish FILE [--title TITLE] [--slug SLUG]
  get ID [--revision NUMBER] [--output FILE]
  replace ID FILE
  version

Set ADMIN_PASSWORD on first start. Client commands require BIBLIOTHECA_TOKEN.
Use --url or BIBLIOTHECA_URL for a server other than http://localhost:3000.
`;

export async function cli(args: string[]) {
  const {
    positionals: [command = "serve", ...params],
    values,
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
      port: { type: "string" },
      host: { type: "string" },
      "data-dir": { type: "string" },
      url: { type: "string" },
      title: { type: "string" },
      slug: { type: "string" },
      output: { type: "string" },
      revision: { type: "string" },
      search: { type: "string" },
    },
  });
  if (values.help || command === "help") {
    console.log(help);
    return;
  }
  if (values.version || command === "version") {
    console.log(project.version);
    return;
  }
  if (command === "serve" && !params.length) {
    if (values.port) process.env.PORT = values.port;
    if (values["data-dir"]) process.env.DATA_DIR = values["data-dir"];
    return values.host || process.env.HOST || "127.0.0.1";
  }
  const arity: Record<string, number> = {
    publish: 1,
    get: 1,
    list: 0,
    replace: 2,
  };
  if (params.length !== arity[command]) throw Error(help);
  const token = process.env.BIBLIOTHECA_TOKEN;
  if (!token) throw Error("Set BIBLIOTHECA_TOKEN from Access settings");
  const url = new URL(
    "/mcp",
    values.url || process.env.BIBLIOTHECA_URL || "http://localhost:3000",
  );
  const headers = { Authorization: "Bearer " + token };
  const client = new Client({
    name: "bibliotheca-cli",
    version: project.version,
  });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers, redirect: "error" },
      }),
    );
    async function call(name: string, input: Record<string, unknown>) {
      const response = await client.callTool({ name, arguments: input });
      if (!Array.isArray(response.content)) throw Error("Missing MCP response");
      const block = response.content[0];
      if (block?.type !== "text") throw Error("Unexpected MCP response");
      if (response.isError) throw Error(block.text);
      return JSON.parse(block.text);
    }
    if (command === "list")
      console.log(
        JSON.stringify(await call("list", { search: values.search }), null, 2),
      );
    else if (command === "get") {
      const result = await call("get", {
        id: params[0],
        revision: values.revision ? Number(values.revision) : undefined,
      });
      const bytes = Buffer.from(result.contentBase64, "base64");
      if (values.output)
        await writeFile(values.output, bytes, { flag: "wx", mode: 0o600 });
      else process.stdout.write(bytes);
    } else {
      const file = params.at(-1)!;
      const bytes = await readFile(file);
      const title = values.title || parse(file).name;
      const metadata =
        command === "replace"
          ? { id: params[0] }
          : {
              title,
              slug:
                values.slug ||
                title
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-|-$/g, ""),
            };
      const prepared = await call(
        command === "replace" ? "prepare_replace" : "prepare_upload",
        {
          ...metadata,
          filename: basename(file),
          sizeBytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          idempotencyKey: randomUUID(),
        },
      );
      const target = new URL(prepared.uploadUrl);
      if (
        target.origin !== url.origin ||
        target.pathname !== "/uploads/" + prepared.uploadId
      )
        throw Error("Unexpected upload target");
      const response = await fetch(target, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/octet-stream" },
        body: bytes,
        redirect: "error",
      });
      if (!response.ok)
        throw Error(
          "Upload failed: " + response.status + " " + (await response.text()),
        );
      console.log(JSON.stringify(await response.json(), null, 2));
    }
  } finally {
    await client.close();
  }
}
