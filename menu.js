document.querySelectorAll("button[data-page]").forEach(btn => {
  btn.addEventListener("click", () => {
    const page = btn.dataset.page;
    window.location.href = page;
  });
});
