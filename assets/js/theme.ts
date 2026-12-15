import { initSearch } from "./search";

export {};

// TODO: add more global states to the window object
declare global {
  interface Window {
    isDark: boolean;
    config?: {
      table?: {
        sort?: boolean;
      };
    };
  }
}

const Tablesort = require("tablesort");

function getScrollTop() {
  return (
    (document.documentElement && document.documentElement.scrollTop) ||
    document.body.scrollTop
  );
}

/**
 * Initialize the mobile menu bar.
 */
function initMenuMobile() {
  const menuToggleMobile = document.getElementById("menu-toggle-mobile");
  const menuMobile = document.getElementById("menu-mobile");
  // If no event listener has been registered yet, add one.
  if (!window.menuToggleMobileEventListener) {
    menuToggleMobile.addEventListener("click", () => {
      document.body.classList.toggle("blur");
      menuToggleMobile.classList.toggle("active");
      menuMobile.classList.toggle("active");
    });
    window.menuToggleMobileEventListener = true;
  }
  // Remove the mask when click on it.
  window._menuMobileOnClickMask = () => {
    menuToggleMobile.classList.remove("active");
    menuMobile.classList.remove("active");
  };
  window.clickMaskEventSet.add(window._menuMobileOnClickMask);
}

function initLanguageSelect() {
  for (const select of document.querySelectorAll<HTMLSelectElement>(
    "select.language-select",
  )) {
    select.addEventListener("change", () => {
      const target = new URL(select.value, window.location.href);
      if (target.protocol === "https:" || target.protocol === "http:") {
        window.location.assign(target.href);
      }
    });
  }
}

/**
 * Set the color theme
 * @param {string} theme
 */
function setColorTheme(theme) {
  window.setTheme(theme);
  window.saveTheme(theme);
}

/**
 * Initialize the switch theme button.
 */
function initSwitchTheme() {
  Array.from(document.getElementsByClassName("theme-switch")).forEach(
    (themeSwitch) => {
      themeSwitch.addEventListener("click", () => {
        const currentTheme = document.body.getAttribute("theme");
        if (currentTheme === "dark") {
          setColorTheme("light");
        } else {
          setColorTheme("dark");
        }
        for (const event of window.switchThemeEventSet) event();
      });
    },
  );
}

/**
 * Initialize the select theme button.
 */
function initSelectTheme() {
  Array.from(document.getElementsByClassName("color-theme-select")).forEach(
    (themeSelect) => {
      // Get the current theme
      const currentTheme = document.body.getAttribute("theme");
      // Set the selected Index
      for (let j = 0; j < themeSelect.options.length; j++) {
        const i = themeSelect.options[j];
        if (i.value === currentTheme) {
          themeSelect.selectedIndex = j;
          break;
        }
      }

      themeSelect.addEventListener("change", () => {
        const theme = themeSelect.value;
        window.localStorage && localStorage.setItem("theme", theme);
        if (theme !== "auto") {
          setColorTheme(theme);
        } else {
          if (
            window.matchMedia &&
            window.matchMedia("(prefers-color-scheme: dark)").matches
          ) {
            setColorTheme("dark");
          } else {
            setColorTheme("light");
          }
        }
        for (const event of window.switchThemeEventSet) event();
      });
    },
  );
}

function initDetails() {
  document.querySelectorAll(".details").forEach(($details) => {
    const $summary = $details.getElementsByClassName(
      "details-summary",
    )[0] as HTMLDivElement;
    const content = $summary.nextElementSibling as HTMLDivElement;
    if ($details.classList.contains("open")) {
      content.style.maxHeight = "fit-content";
    }
    $summary.addEventListener(
      "click",
      () => {
        if ($details.classList.contains("open")) {
          content.style.maxHeight = "0px";
        } else {
          content.style.maxHeight = "fit-content";
        }
        $details.classList.toggle("open");
      },
      false,
    );
    addEventListener("beforeprint", () => {
      if ($details.classList.contains("open")) {
        return;
      }
      $summary.click();
    });
  });
}

function initLightGallery() {
  if (window.config.lightGallery) {
    lightGallery(
      document.querySelector("article.page.single") ||
        document.getElementById("content"),
      window.config.lightGallery,
    );
  }
}

function initTablesort() {
  if (window.config?.table?.sort) {
    document
      .querySelectorAll(".content table")
      .forEach((table) => new Tablesort(table));
  }
}

function initToc() {
  const toc = document.getElementById("toc-auto");
  const tocCore = toc?.querySelector("nav");

  if (!toc || !tocCore || getComputedStyle(toc).display === "none") {
    if (window._tocOnScroll) window.scrollEventSet.delete(window._tocOnScroll);
  } else {
    const tocLinkElements = tocCore.querySelectorAll("a:first-child");
    const tocLiElements = tocCore.getElementsByTagName("li");
    const headerLinkElements = document.getElementsByClassName(
      "headerLink",
    ) as HTMLCollectionOf<HTMLHeadingElement>;
    const headerIsFixed =
      document.body.getAttribute("header-desktop") !== "normal";
    const headerHeight = document.getElementById("header-desktop").offsetHeight;
    const TOP_SPACING = 20 + (headerIsFixed ? headerHeight : 0);
    const minTocTop = toc.offsetTop;
    const minScrollTop =
      minTocTop - TOP_SPACING + (headerIsFixed ? 0 : headerHeight);
    window._tocOnScroll =
      window._tocOnScroll ||
      (() => {
        const footerTop = document.getElementById("post-footer").offsetTop;
        const maxTocTop = footerTop - toc.getBoundingClientRect().height;
        const maxScrollTop =
          maxTocTop - TOP_SPACING + (headerIsFixed ? 0 : headerHeight);
        if (window.newScrollTop < minScrollTop) {
          // If scroll to the top of the page
          // Set toc to absolute
          toc.style.position = "absolute";
          toc.style.top = `${minTocTop}px`;
        } else if (window.newScrollTop > maxScrollTop) {
          // If scroll to the bottom of the page
          // Set toc to absolute
          toc.style.position = "absolute";
          toc.style.top = `${maxTocTop}px`;
        } else {
          // If in the middle
          // Set toc to fixed with TOP_SPACING
          toc.style.position = "fixed";
          toc.style.top = `${TOP_SPACING}px`;
        }
        // Update the active toc link
        // Return directly if no toc link
        if (tocLinkElements.length === 0) return;

        let activeTocIndex = -1;
        const INDEX_SPACING = TOP_SPACING + window.newScrollTop;
        // If the INDEX_SPACING is below the last header link
        // activate the last element
        if (headerLinkElements.length > 0) {
          if (
            headerLinkElements[headerLinkElements.length - 1].offsetTop <
            INDEX_SPACING
          ) {
            activeTocIndex = headerLinkElements.length - 1;
          } else {
            // Otherwise activate the element that is in between
            // Use offsetTop instead of getBoundingClientRect().top for better performance
            for (let i = 0; i < headerLinkElements.length - 1; i++) {
              const thisTop = headerLinkElements[i].offsetTop;
              const nextTop = headerLinkElements[i + 1].offsetTop;
              if (thisTop <= INDEX_SPACING && nextTop > INDEX_SPACING) {
                activeTocIndex = i;
                break;
              }
            }
          }
        }
        // Remove all legacy states
        Array.from(tocLinkElements).forEach((tocLink) =>
          tocLink.classList.remove("active"),
        );
        Array.from(tocLiElements).forEach((tocLi) =>
          tocLi.classList.remove("has-active"),
        );

        // Set the tocLinkElement to active
        // and all its parent to has-active
        if (activeTocIndex >= 0 && activeTocIndex < tocLinkElements.length) {
          tocLinkElements[activeTocIndex].classList.add("active");
          // tocLinkElements[activeTocIndex].scrollIntoView({
          //   behavior: 'smooth',
          //   block: 'center'
          // })
          let parent = tocLinkElements[activeTocIndex].parentElement;
          while (parent !== tocCore) {
            parent.classList.add("has-active");
            parent = parent.parentElement.parentElement;
          }
        }
      });
    window._tocOnScroll();
    window.scrollEventSet.add(window._tocOnScroll);
  }
}

function initTocDialog() {
  const dialog: HTMLDialogElement | null =
    document.querySelector("#toc-dialog");
  const openButton = document.querySelector("#toc-drawer-button");
  if (!dialog || !openButton) {
    return;
  }
  openButton.addEventListener("click", () => {
    dialog.showModal();
    document.activeElement?.blur();
  });
  dialog.addEventListener("click", (e) => {
    dialog.close();
  });
}
function initMapbox() {
  if (window.config.mapbox) {
    mapboxgl.accessToken = window.config.mapbox.accessToken;
    mapboxgl.setRTLTextPlugin(window.config.mapbox.RTLTextPlugin);
    window._mapboxArr = window._mapboxArr || [];
    Array.from(document.getElementsByClassName("mapbox")).forEach(($mapbox) => {
      const {
        lng,
        lat,
        zoom,
        lightStyle,
        darkStyle,
        marked,
        navigation,
        geolocate,
        scale,
        fullscreen,
      } = window.config.data[$mapbox.id];
      const mapbox = new mapboxgl.Map({
        container: $mapbox,
        center: [lng, lat],
        zoom,
        minZoom: 0.2,
        style: window.isDark ? darkStyle : lightStyle,
        attributionControl: false,
      });
      if (marked) {
        new mapboxgl.Marker().setLngLat([lng, lat]).addTo(mapbox);
      }
      if (navigation) {
        mapbox.addControl(new mapboxgl.NavigationControl(), "bottom-right");
      }
      if (geolocate) {
        mapbox.addControl(
          new mapboxgl.GeolocateControl({
            positionOptions: {
              enableHighAccuracy: true,
            },
            showUserLocation: true,
            trackUserLocation: true,
          }),
          "bottom-right",
        );
      }
      if (scale) {
        mapbox.addControl(new mapboxgl.ScaleControl());
      }
      if (fullscreen) {
        mapbox.addControl(new mapboxgl.FullscreenControl());
      }
      mapbox.addControl(new MapboxLanguage());
      window._mapboxArr.push(mapbox);
    });
    window._mapboxOnSwitchTheme = () => {
      window._mapboxArr.forEach((mapbox) => {
        const $mapbox = mapbox.getContainer();
        const { lightStyle, darkStyle } = window.config.data[$mapbox.id];
        mapbox.setStyle(window.isDark ? darkStyle : lightStyle);
        mapbox.addControl(new MapboxLanguage());
      });
    };
    window.switchThemeEventSet.add(window._mapboxOnSwitchTheme);
  }
}

function initTypeit() {
  if (window.config.typeit) {
    const typeitConfig = window.config.typeit;
    const speed = typeitConfig.speed ? typeitConfig.speed : 100;
    const cursorSpeed = typeitConfig.cursorSpeed
      ? typeitConfig.cursorSpeed
      : 1000;
    const cursorChar = typeitConfig.cursorChar ? typeitConfig.cursorChar : "|";
    Object.values(typeitConfig.data).forEach((group) => {
      const typeone = (i) => {
        const id = group[i];
        if (!document.getElementById(id).hasAttribute("data-typeit-id")) {
          const instance = new TypeIt(`#${id}`, {
            strings: window.config.data[id],
            speed,
            lifeLike: true,
            cursorSpeed,
            cursorChar,
            waitUntilVisible: true,
            afterComplete: () => {
              if (i === group.length - 1) {
                if (typeitConfig.duration >= 0) {
                  window.setTimeout(() => {
                    instance.destroy();
                  }, typeitConfig.duration);
                }
                return;
              }
              instance.destroy();
              typeone(i + 1);
            },
          }).go();
        }
      };
      typeone(0);
    });
  }
}

function onScroll() {
  const backToTop = document.getElementById("back-to-top-button");
  function handleScrollEvent() {
    window.newScrollTop = getScrollTop();
    if (window.newScrollTop > 20) {
      backToTop.style.opacity = "1";
    } else {
      backToTop.style.opacity = "0";
    }
    for (const event of window.scrollEventSet) event();
    window.oldScrollTop = window.newScrollTop;
  }
  window.addEventListener("scroll", handleScrollEvent, false);
}

function onResize() {
  window.addEventListener(
    "resize",
    () => {
      if (!window._resizeTimeout) {
        window._resizeTimeout = window.setTimeout(() => {
          window._resizeTimeout = null;
          for (const event of window.resizeEventSet) event();
        }, 100);
      }
    },
    false,
  );
}

function onClickMask() {
  document.getElementById("mask").addEventListener(
    "click",
    () => {
      for (const event of window.clickMaskEventSet) event();
      document.body.classList.remove("blur");
    },
    false,
  );
}

function initCodeblocks() {
  document.querySelectorAll(".code-block").forEach((codeBlock) => {
    // the queries are guaranteed to be successful
    const titleButton = codeBlock.querySelector(
      "button.code-block-button",
    ) as HTMLDivElement;
    const chroma = codeBlock.querySelector("code.chroma") as HTMLElement;
    const copyCodeButton = codeBlock.querySelector(
      "button.copy-code-button",
    ) as HTMLButtonElement;
    const copyIcon = copyCodeButton.querySelector(
      "span.copy-icon",
    ) as SVGElement;
    const checkIcon = copyCodeButton.querySelector(
      "span.check-icon",
    ) as SVGElement;
    const wrapCodeButton = codeBlock.querySelector(
      "button.wrap-code-button",
    ) as HTMLButtonElement;
    const toggleLineNumbersButton = codeBlock.querySelector(
      "button.line-number-button",
    ) as HTMLButtonElement;

    chroma.style.maxHeight = "fit-content";

    // handle expanding and collapsing code blocks
    titleButton.addEventListener("click", () => {
      codeBlock.classList.toggle("is-open");
      codeBlock.classList.toggle("is-closed");
    });

    // handle copying code to clipboard
    copyCodeButton?.addEventListener("click", () => {
      navigator.clipboard.writeText(chroma.textContent);
      // toggle icons
      copyIcon.style.display = "none";
      checkIcon.style.display = "block";
      setTimeout(() => {
        copyIcon.style.display = "block";
        checkIcon.style.display = "none";
      }, 3000);
    });

    // handle wrapping lines in code blocks
    wrapCodeButton?.addEventListener("click", () => {
      chroma.style.maxHeight = "fit-content";
      codeBlock.classList.toggle("is-wrap");
    });

    toggleLineNumbersButton.addEventListener("click", () => {
      codeBlock.classList.toggle("show-line-numbers");
    });

    addEventListener("beforeprint", (_) => {
      if (codeBlock.classList.contains("is-closed")) {
        titleButton.click();
      }
      if (!codeBlock.classList.contains("is-wrap")) {
        wrapCodeButton.click();
      }
    });
  });
}

function init() {
  window.isDark = document.body.getAttribute("theme") !== "light";
  window.newScrollTop = getScrollTop();
  window.oldScrollTop = window.newScrollTop;
  window.scrollEventSet = new Set();
  window.resizeEventSet = new Set();
  window.clickMaskEventSet = new Set();
  initMenuMobile();
  initLanguageSelect();
  initSwitchTheme();
  initSelectTheme();
  initSearch(window.clickMaskEventSet);
  initCodeblocks();
  initDetails();
  initLightGallery();
  initTablesort();
  initTypeit();
  initMapbox();
  initToc();
  initTocDialog();
  onScroll();
  onResize();
  onClickMask();
}

init();
