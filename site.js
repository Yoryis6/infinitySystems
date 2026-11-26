"use strict";

document.documentElement.classList.add("js");

const contactEmail = "diomedesjpp@hotmail.com";

const menuToggle = document.querySelector(".menu-toggle");
const siteNav = document.querySelector("#site-navigation");

if (menuToggle && siteNav) {
  const closeMenu = () => {
    menuToggle.setAttribute("aria-expanded", "false");
    siteNav.classList.remove("is-open");
  };

  menuToggle.addEventListener("click", () => {
    const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!isOpen));
    siteNav.classList.toggle("is-open", !isOpen);
  });

  siteNav.addEventListener("click", (event) => {
    if (event.target.closest("a")) closeMenu();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
}

const revealElements = document.querySelectorAll(".reveal-on-scroll");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let revealObserver = null;

if (reducedMotion || !("IntersectionObserver" in window)) {
  revealElements.forEach((element) => element.classList.add("is-visible"));
} else {
  revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.12 }
  );

  revealElements.forEach((element) => revealObserver.observe(element));
}

document.querySelectorAll("[data-mailto-form]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const values = new FormData(form);
    const fullName = [values.get("firstName"), values.get("lastName")]
      .filter(Boolean)
      .join(" ");
    const subject = `Solicitud de contacto - ${fullName}`;
    const body = [
      `Nombre: ${fullName}`,
      `Correo: ${values.get("email")}`,
      `Teléfono: ${values.get("phone") || "No indicado"}`,
      "",
      "Mensaje:",
      values.get("message"),
    ].join("\n");
    const mailto = `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    const status = form.querySelector("[data-form-status]");
    if (status) {
      status.textContent =
        "Se abrirá tu aplicación de correo para que revises y envíes la solicitud.";
    }

    window.location.href = mailto;
  });
});

const newsRoot = document.querySelector("[data-news]");

if (newsRoot) {
  const filterList = newsRoot.querySelector("[data-news-filters]");
  const articleList = newsRoot.querySelector("[data-news-list]");
  const status = newsRoot.querySelector("[data-news-status]");
  let articles = [];
  let selectedSource = "Todas";

  const formatDate = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("es-CO", { dateStyle: "medium" }).format(date);
  };

  const createArticleCard = (article, index) => {
    const card = document.createElement("article");
    card.className = "news-card reveal-on-scroll";
    card.style.setProperty("--reveal-delay", `${Math.min(index % 5, 4) * 70}ms`);

    const source = document.createElement("p");
    source.className = "news-card-source";
    source.textContent = article.source || "Fuente oficial";
    card.append(source);

    const title = document.createElement("h3");
    title.textContent = article.title;
    card.append(title);

    const dateText = formatDate(article.publishedAt);
    if (dateText) {
      const date = document.createElement("time");
      date.className = "news-card-date";
      date.dateTime = article.publishedAt;
      date.textContent = dateText;
      card.append(date);
    }

    if (article.summary) {
      const summary = document.createElement("p");
      summary.className = "news-card-summary";
      summary.textContent = article.summary;
      card.append(summary);
    }

    let articleUrl;
    try {
      articleUrl = new URL(article.url);
    } catch {
      articleUrl = null;
    }

    if (articleUrl && articleUrl.protocol === "https:") {
      const link = document.createElement("a");
      link.className = "text-link";
      link.href = articleUrl.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Leer en la fuente";
      card.append(link);
    }

    return card;
  };

  const renderArticles = () => {
    const visibleArticles =
      selectedSource === "Todas"
        ? articles
        : articles.filter((article) => article.source === selectedSource);

    articleList.replaceChildren();
    visibleArticles.forEach((article, index) => {
      articleList.append(createArticleCard(article, index));
    });

    if (visibleArticles.length === 0) {
      status.textContent =
        articles.length === 0
          ? "Todavía no hay noticias disponibles. La caché se actualizará desde las fuentes oficiales."
          : "No hay noticias disponibles para esta fuente.";
      status.hidden = false;
      return;
    }

    status.hidden = true;
    articleList.querySelectorAll(".reveal-on-scroll").forEach((card) => {
      if (reducedMotion || !("IntersectionObserver" in window)) {
        card.classList.add("is-visible");
      } else {
        revealObserver.observe(card);
      }
    });
  };

  const renderFilters = (sources) => {
    const names = ["Todas", ...new Set(sources)];
    filterList.replaceChildren();

    names.forEach((name) => {
      const button = document.createElement("button");
      button.className = "news-filter";
      button.type = "button";
      button.textContent = name;
      button.setAttribute("aria-pressed", String(name === selectedSource));
      button.addEventListener("click", () => {
        selectedSource = name;
        filterList.querySelectorAll(".news-filter").forEach((filter) => {
          filter.setAttribute(
            "aria-pressed",
            String(filter.textContent === selectedSource)
          );
        });
        renderArticles();
      });
      filterList.append(button);
    });
  };

  fetch("public/data/noticias.json")
    .then((response) => {
      if (!response.ok) {
        throw new Error(`No se pudo cargar la caché (${response.status}).`);
      }
      return response.json();
    })
    .then((data) => {
      articles = Array.isArray(data.articles) ? data.articles : [];
      const sourceNames = Array.isArray(data.sourceStatus)
        ? data.sourceStatus.map((source) => source.name)
        : [];
      const sources = [
        ...new Set([
          ...sourceNames,
          ...articles.map((article) => article.source).filter(Boolean),
        ]),
      ];
      renderFilters(sources);
      renderArticles();
    })
    .catch((error) => {
      status.textContent = `No se pudieron cargar las noticias: ${error.message}`;
      status.hidden = false;
    });
}
