async function main() {
  const base = new URL(".", window.location.href).href.replace(/\/$/, "");
  const endpoint = `${base}`;
  document.getElementById("endpoint").textContent = `Extension configuration URL: ${endpoint}`;
  document.getElementById("config-link").href = `${base}/websites.json`;
  document.getElementById("copy-link").addEventListener("click", async () => {
    await navigator.clipboard.writeText(endpoint);
    document.getElementById("copy-link").textContent = "Copied";
    setTimeout(() => document.getElementById("copy-link").textContent = "Copy configuration URL", 1500);
  });

  const response = await fetch("websites.json");
  if (!response.ok) throw new Error(`Configuration returned HTTP ${response.status}`);
  const websites = await response.json();
  const stores = websites.flatMap((website) => website.regions);
  const groups = [
    ["EMEA", stores.filter((store) => store.code.startsWith("EMEA_"))],
    ["APAC", stores.filter((store) => store.code.startsWith("APAC_"))],
    ["NA", stores.filter((store) => store.code.startsWith("NA_"))],
  ];
  document.getElementById("total").textContent = stores.length;
  document.getElementById("emea").textContent = groups[0][1].length;
  document.getElementById("apac").textContent = groups[1][1].length;
  document.getElementById("na").textContent = groups[2][1].length;
  const container = document.getElementById("stores");
  container.replaceChildren(...groups.map(([name, regions]) => {
    const column = document.createElement("div");
    column.className = "group";
    const heading = document.createElement("h3");
    heading.textContent = `${name} (${regions.length})`;
    column.append(heading, ...regions.map((region) => {
      const item = document.createElement("div");
      item.className = "store";
      const title = document.createElement("strong");
      title.textContent = `${region.name} · ${region.locale}`;
      const url = document.createElement("span");
      url.textContent = region.baseUrl;
      item.append(title, url);
      return item;
    }));
    return column;
  }));
}

main().catch((error) => {
  document.getElementById("stores").textContent = `Configuration unavailable: ${error.message}`;
});
