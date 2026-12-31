// pages ou les pdfs peuvent s'ouvrir
const COLLECTIONS = {
  projects:  { folder: "projects",  page: "projects.html" },
  tutorials: { folder: "tutorials", page: "tutorials.html" }
};

// lib pour ouvrir les PDF 
const PDFJS_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";

// =======================================================================
// header et footer, qui sont dans partial/
async function loadPartial(id, file) {
  const element = document.getElementById(id);
  if (!element) return;
  try {
    const response = await fetch(file);
    if (!response.ok) throw new Error("HTTP " + response.status);
    element.innerHTML = await response.text();
  } catch (error) {
    console.error("Failed to load " + file, error);
  }
}

// =======================================================================

//  recup des pdf de tutos et projets
// "mon-tuto.pdf" -> titre "Mon tuto"
// Les annexes et images sont dans un dossier (le nom change rien mais utile pr se retrouver)
// exemple tutorials/mon-tuto.pdf donne le pdf sans rien d'autre
// tutorials/mon-tuto/mon-tuto.pdf + img1.jpg + img2.jpg + proj.zip donne le pdf, 
// les images affichées au début en carousel et le proj.zip en annexe a DL
// mache pareil pr projects/mon-proj/
function getDocumentInfo(entry) {
  const name = entry.pdf.split("/").pop();
  let title = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || name;
  title = title.charAt(0).toUpperCase() + title.slice(1);

  return {
    path: entry.pdf,
    title,
    section: entry.section,
    images: entry.images || [],
    attachments: entry.attachments || []
  };
}

function compareDocuments(a, b) {
  return a.title.localeCompare(b.title, "fr", { numeric: true });
}

// docs de github
const IGNORED_FILES = [".gitkeep", ".ds_store"];

// lis les /list.json: { "mon-doc.pdf": ["annexe1.gcode", ...], ... } générés par l'action git
const structureCache = {};
async function fetchStructure(folder) {
  if (structureCache[folder]) return structureCache[folder];

  const response = await fetch(folder + "/list.json", { cache: "no-store" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const data = await response.json();

  const structure = { entries: data.filter(e => e.pdf) };
  structureCache[folder] = structure;
  return structure;
}

function fileUrl(path) {
  return currentFolder + "/" + path.split("/").map(encodeURIComponent).join("/");
}

/* ==========================================================
   PROJECTS / TUTORIALS PAGE: list + PDF viewer
   ========================================================== */
let items = [];
let currentFolder = "";
let openSequence = 0;

/* montre list ou PDF viewer selon l'adresse (#nom.pdf) */
async function router() {
  const listView = document.getElementById("list-view");
  const viewerView = document.getElementById("viewer-view");
  const hash = decodeURIComponent(location.hash.slice(1));
  const item = items.find(t => t.path === hash);

  if (!item) {
    openSequence++;
    viewerView.hidden = true;
    listView.hidden = false;
    // "#en-cours" / "#passes": va a la section
    const target = hash && document.getElementById(hash);
    if (target) target.scrollIntoView();
    return;
  }
  listView.hidden = true;
  viewerView.hidden = false;
  window.scrollTo(0, 0);

  const sequence = ++openSequence;
  const url = fileUrl(item.path);
  const content = document.getElementById("document-content");

  document.getElementById("document-title").textContent = item.title;
  document.getElementById("download-link").href = url;
  document.getElementById("attachments").hidden = true;

  content.innerHTML = '<p class="message">Chargement…</p>';

  // On le render et le montre apres
  const wrapper = document.createElement("div");
  document.body.appendChild(wrapper);
  wrapper.style.position = "absolute";
  wrapper.style.visibility = "hidden";
  wrapper.style.width = content.clientWidth + "px";

  try {
    // PDF.js : charge au 1e pdf ouvert
    if (!window.pdfjsLib) {
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = PDFJS_URL;
        s.onload = resolve;
        s.onerror = () => {
          s.remove();
          reject(new Error("Failed to load " + PDFJS_URL));
        };
        document.head.appendChild(s);
      });
    }
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;

    // une image par page, en colonne
    const pdf = await pdfjsLib.getDocument(url).promise;
    const width = wrapper.clientWidth || 800;
    const ratio = window.devicePixelRatio || 1;

    for (let n = 1; n <= pdf.numPages; n++) {
      if (sequence !== openSequence) break;
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width / base.width) * ratio });

      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      wrapper.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    }

    if (sequence !== openSequence) { wrapper.remove(); return; }
    wrapper.removeAttribute("style");
    content.innerHTML = "";
    content.appendChild(wrapper);
  } catch (error) {
    console.error(error);
    wrapper.remove();
    if (sequence !== openSequence) return;
    content.innerHTML = '<p class="message error">Impossible d\'afficher ce document.</p>';
  }

  // Carrousel du document
  const carousel = document.getElementById("doc-carousel");
  const imagesWrapper = document.getElementById("doc-carousel-images");
  const dotsWrapper = document.getElementById("doc-carousel-dots");
  imagesWrapper.innerHTML = "";
  dotsWrapper.innerHTML = "";
  carousel.hidden = item.images.length === 0;

  if (item.images.length > 0) {
    const prev = document.getElementById("doc-carousel-prev");
    const next = document.getElementById("doc-carousel-next");
    let index = 0;

    const images = item.images.map((path, i) => {
      const img = document.createElement("img");
      img.src = fileUrl(path);
      img.alt = "";
      if (i === 0) img.classList.add("active");
      imagesWrapper.appendChild(img);
      return img;
    });
    const dots = item.images.map((_, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", "Aller à l'image " + (i + 1));
      if (i === 0) b.classList.add("active");
      b.addEventListener("click", () => goTo(i));
      dotsWrapper.appendChild(b);
      return b;
    });

    function goTo(n) {
      images[index].classList.remove("active");
      dots[index].classList.remove("active");
      index = (n + images.length) % images.length;
      images[index].classList.add("active");
      dots[index].classList.add("active");
    }
    prev.hidden = next.hidden = dotsWrapper.hidden = images.length < 2;
    prev.onclick = () => goTo(index - 1);
    next.onclick = () => goTo(index + 1);
  }

  // Pièces jointes : fichiers du dossier <dossier>/<nom-du-pdf>/
  const ul = document.getElementById("attachment-list");
  ul.innerHTML = "";

  for (const file of item.attachments) {
    const fileName = file.split("/").pop();
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "attachment";
    a.href = fileUrl(file);
    a.download = fileName;

    const name = document.createElement("span");
    name.className = "attachment-name";
    name.textContent = fileName;
    const ext = document.createElement("span");
    ext.className = "attachment-ext";
    ext.textContent = fileName.includes(".") ? fileName.split(".").pop().toUpperCase() : "FICHIER";

    a.append(name, ext);
    li.appendChild(a);
    ul.appendChild(li);
  }
  document.getElementById("attachments").hidden = item.attachments.length === 0;
}

// CAROUSEL de la 1e page
const CAROUSEL_FOLDER = "resources/carousel";
const CAROUSEL_DELAY = 5000;      // bouge toutes les 5 secondes, ca avait l'air OK

// init, classique shit
async function init() {
  await Promise.all([
    loadPartial("header", "partials/header.html"),
    loadPartial("footer", "partials/footer.html")
  ]);

  // variables
  document.querySelectorAll("[data-year]").forEach(e => { e.textContent = new Date().getFullYear(); });
  document.title = "SiERA - " + document.title;

  // active Link
  let page = location.pathname.split("/").pop() || "index.html";
  if (!page.includes(".")) page += ".html";
  document.querySelectorAll(".header-bar nav > a, .header-bar nav .nav-item > a").forEach(link => {
    if (link.getAttribute("href") === page) link.classList.add("active");
  });

  // logo
  const logo = document.querySelector(".logo");
  const logoImg = logo && logo.querySelector("img");
  if (logoImg) {
    const noImage = () => logo.classList.add("no-image");
    logoImg.addEventListener("error", noImage);
    if (logoImg.complete && logoImg.naturalWidth === 0) noImage();
  }

  // menu hamburger (coucou bayrou) si petit ecran
  const toggleButton = document.getElementById("menu-toggle");
  const nav = document.querySelector(".header-bar nav");
  if (toggleButton && nav) {
    const closeMenu = () => nav.classList.remove("open");
    toggleButton.addEventListener("click", () => nav.classList.toggle("open"));
    nav.addEventListener("click", e => { if (e.target.tagName === "A") closeMenu(); });
    window.addEventListener("resize", () => { if (window.innerWidth > 1024) closeMenu(); });
  }

  // header avec menus déroulants "Nos projets" et "Tutos"
  for (const [key, config] of Object.entries(COLLECTIONS)) {
    const ul = document.getElementById("submenu-" + key);
    if (!ul || ul.children.length > 0) continue;
    const item = ul.closest(".nav-item");

    try {
      const structure = await fetchStructure(config.folder);
      const docs = structure.entries.map(getDocumentInfo).sort(compareDocuments);
      if (docs.length === 0) { item.classList.add("nav-item--empty"); continue; }

      for (const d of docs) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = config.page + "#" + encodeURIComponent(d.path);
        const maxLength = 35;
        a.textContent = d.title.length > maxLength
            ? d.title.substring(0, maxLength - 3) + "..."
            : d.title;

        a.title = d.title;
        li.appendChild(a);
        ul.appendChild(li);
      }
    } catch (error) {
      console.warn("Submenu \"" + key + "\" unavailable:", error);
      item.classList.add("nav-item--empty");
    }
  }

  // Carrousel de la page d'accueil
  const section = document.getElementById("carousel");
  if (section) {
    let files = [];
    try {
      const response = await fetch(CAROUSEL_FOLDER + "/list.json", { cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      files = await response.json();
    } catch (error) {
      console.warn("Carousel unavailable (" + CAROUSEL_FOLDER + "/list.json):", error);
    }

    if (Array.isArray(files) && files.length > 0) {
      const imagesWrapper = document.getElementById("carousel-images");
      const dotsWrapper = document.getElementById("carousel-dots");
      const prev = document.getElementById("carousel-prev");
      const next = document.getElementById("carousel-next");
      const singleImage = files.length < 2;
      let index = 0;
      let timer = null;

      const images = files.map((name, i) => {
        const img = document.createElement("img");
        img.src = CAROUSEL_FOLDER + "/" + encodeURIComponent(name);
        img.alt = "";
        img.loading = i === 0 ? "eager" : "lazy";
        if (i === 0) img.classList.add("active");
        imagesWrapper.appendChild(img);
        return img;
      });

      const dots = files.map((_, i) => {
        const button = document.createElement("button");
        button.type = "button";
        if (i === 0) button.classList.add("active");
        button.addEventListener("click", () => goTo(i));
        dotsWrapper.appendChild(button);
        return button;
      });

      function goTo(newIndex) {
        images[index].classList.remove("active");
        dots[index].classList.remove("active");
        index = (newIndex + files.length) % files.length;
        images[index].classList.add("active");
        dots[index].classList.add("active");
        restart();
      }

      function restart() {
        if (singleImage) return;
        clearInterval(timer);
        timer = setInterval(() => goTo(index + 1), CAROUSEL_DELAY);
      }

      // No need for arrows or dots if there's only one image
      prev.hidden = next.hidden = dotsWrapper.hidden = singleImage;
      prev.addEventListener("click", () => goTo(index - 1));
      next.addEventListener("click", () => goTo(index + 1));
      // Pause the slideshow while hovering over the carousel
      section.addEventListener("mouseenter", () => clearInterval(timer));
      section.addEventListener("mouseleave", restart);

      section.hidden = false;
      document.body.classList.add("has-carousel");
      restart();
    }
  }

  // pages projets / tutos
  const root = document.querySelector("[data-collection]");
  if (!root) return;

  const key = root.dataset.collection;
  currentFolder = COLLECTIONS[key].folder;

  const message = document.getElementById("list-message");

  const lists = key === "tutorials"
    ? {
        "basics": document.getElementById("item-list-bases"),
        "tools-software": document.getElementById("item-list-outils"),
        "components": document.getElementById("item-list-components")
      }
    : {
        "actuel": document.getElementById("item-list"),
        "passe": document.getElementById("item-list-past")
      };

  try {
    const structure = await fetchStructure(currentFolder);
    items = structure.entries.map(getDocumentInfo).sort(compareDocuments);
  } catch (error) {
    // list.json introuvable : on affiche les categories vides, le detail reste dans la console
    console.error(error);
  }

  if (items.length === 0) {
    message.textContent = "";
  } else {
    message.remove();
  }

  for (const ul of Object.values(lists)) {
    ul.innerHTML = "";
  }

  for (const t of items) {
    const ul = lists[t.section];
    if (!ul) continue;

    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "doc-item";
    a.href = "#" + encodeURIComponent(t.path);

    const title = document.createElement("span");
    title.className = "doc-title";
    title.textContent = t.title;

    const text = document.createElement("span");
    text.className = "doc-text";
    text.appendChild(title);

    const more = document.createElement("span");
    more.className = "doc-more";
    more.textContent = "Voir plus >";

    if (t.images.length > 0) {
      const cover = document.createElement("img");
      cover.className = "doc-cover";
      cover.src = fileUrl(t.images[0]);
      cover.alt = "";
      cover.loading = "lazy";
      a.append(cover);
    }
    a.append(text, more);
    li.appendChild(a);
    ul.appendChild(li);
  }

  // Message si une catégorie est vide, histoire de pas laisser tout vide
  for (const ul of Object.values(lists)) {
    if (ul.children.length === 0) {
      ul.innerHTML = '<li class="message">Rien pour le moment. Revenez bientôt !</li>';
    }
  }

  window.addEventListener("hashchange", router);
  router();
}

init();