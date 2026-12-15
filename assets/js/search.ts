interface SearchResult {
  url: string;
  title: string;
  snippet: string;
}

interface SearchClient {
  search(query: string, options: { limit: number }): Promise<{ results: SearchResult[] }>;
}

export function initSearch(closeOnMask: Set<() => void>) {
  const template = document.querySelector<HTMLTemplateElement>("#search-result-template");
  if (!template) return;

  let client: Promise<SearchClient> | undefined;
  const mobileViewport = matchMedia("(max-width: 680px)");

  for (const suffix of ["desktop", "mobile"]) {
    const mobile = suffix === "mobile";
    const header = document.getElementById(`header-${suffix}`);
    const input = document.querySelector<HTMLInputElement>(`#search-input-${suffix}`);
    const toggle = document.getElementById(`search-toggle-${suffix}`);
    const clear = document.getElementById(`search-clear-${suffix}`);
    const loading = document.getElementById(`search-loading-${suffix}`);
    const dropdown = document.getElementById(`search-dropdown-${suffix}`);
    const list = document.getElementById(`search-list-${suffix}`);
    const status = document.getElementById(`search-status-${suffix}`);
    const limit = Number(input.dataset.searchLimit);
    let options: HTMLAnchorElement[] = [];
    let active = -1;
    let request = 0;

    function setActive(index: number) {
      options[active]?.setAttribute("aria-selected", "false");
      active = index;
      const option = options[active];
      if (option) {
        option.setAttribute("aria-selected", "true");
        input.setAttribute("aria-activedescendant", option.id);
        option.scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    }

    function showResults(results: SearchResult[], message = "") {
      setActive(-1);
      list.replaceChildren();
      options = results.map((result, index) => {
        const item = template.content.firstElementChild.cloneNode(true) as HTMLElement;
        const link = item.querySelector("a");
        link.id = `search-option-${suffix}-${index}`;
        link.href = result.url;
        link.querySelector(".suggestion-title").textContent = result.title;
        const snippet = link.querySelector(".suggestion-context");
        snippet.textContent = result.snippet;
        if (!result.snippet) snippet.remove();

        list.append(item);
        return link;
      });

      list.hidden = options.length === 0;
      status.textContent = message;
      status.hidden = !message;
      dropdown.hidden = list.hidden && status.hidden;
      input.setAttribute("aria-expanded", String(!list.hidden));
    }

    async function search() {
      const current = ++request;
      const query = input.value.trim();
      showResults([]);
      clear.hidden = input.value === "" || Boolean(query);
      loading.hidden = !query;
      input.setAttribute("aria-busy", String(Boolean(query)));
      if (!query) return;

      client ??= import(input.dataset.searchClient)
        .then(({ createSearch }) => createSearch() as SearchClient)
        .catch((error) => {
          client = undefined;
          throw error;
        });

      try {
        const { results } = await (await client).search(query, { limit });
        if (current === request) showResults(results, results.length ? "" : status.dataset.noResults);
      } catch {
        if (current === request) showResults([], status.dataset.error);
      } finally {
        if (current === request) {
          loading.hidden = true;
          clear.hidden = input.value === "";
          input.setAttribute("aria-busy", "false");
        }
      }
    }

    function open() {
      header.classList.add("open");
      document.body.classList.add("blur");
      input.focus();
    }

    function close() {
      if (!header.classList.contains("open")) return;
      header.classList.remove("open");
      document.body.classList.remove("blur");
      input.blur();
      input.value = "";
      void search();

      if (mobile) {
        document.getElementById("menu-toggle-mobile").classList.remove("active");
        document.getElementById("menu-mobile").classList.remove("active");
      }
    }

    toggle.addEventListener("click", open);
    input.addEventListener("focus", open);
    input.addEventListener("input", (event: InputEvent) => {
      if (!event.isComposing) void search();
    });
    input.addEventListener("compositionend", search);
    clear.addEventListener("click", () => {
      input.value = "";
      void search();
      input.focus();
    });
    document.getElementById(`search-cancel-${suffix}`)?.addEventListener("click", close);
    closeOnMask.add(close);
    mobileViewport.addEventListener("change", close);

    input.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        if (!mobile) toggle.focus();
      } else if (options.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        const next = event.key === "ArrowDown" ? active + 1 : (active < 0 ? -1 : active - 1);
        setActive((next + options.length) % options.length);
      } else if (event.key === "Enter" && options.length) {
        event.preventDefault();
        (options[active] ?? options[0]).click();
      }
    });

    if (!mobile) {
      document.addEventListener("keydown", (event) => {
        if (!mobileViewport.matches && (event.ctrlKey || event.metaKey) && event.code === "KeyK") {
          event.preventDefault();
          open();
        }
      });
    }
  }
}
