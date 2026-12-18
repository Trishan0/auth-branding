/** @odoo-module **/

let fallbackTimer;

function setLoaderVisible(visible) {
    window.clearTimeout(fallbackTimer);
    if (visible) {
        fallbackTimer = window.setTimeout(() => setLoaderVisible(false), 5000);
    }
    for (const loader of document.querySelectorAll(".ab-page-loader")) {
        loader.classList.toggle("is-hidden", !visible);
    }
}

function hideLoader() {
    window.setTimeout(() => setLoaderVisible(false), 120);
}

if (document.readyState === "complete") {
    hideLoader();
} else {
    window.addEventListener("load", hideLoader, { once: true });
}

document.addEventListener("submit", (event) => {
    if (event.target.closest("body[class*='ab-template-']")) {
        // Let other submit handlers finish validation first.
        window.setTimeout(() => {
            if (!event.defaultPrevented) {
                setLoaderVisible(true);
            }
        }, 0);
    }
});

window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
        setLoaderVisible(false);
    }
});
if (document.querySelector(".ab-page-loader:not(.is-hidden)")) {
    setLoaderVisible(true);
}
