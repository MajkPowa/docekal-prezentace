(() => {
  const dialog = document.querySelector(".pages-share-dialog");
  if (!dialog) return;
  const address = dialog.querySelector("input");
  const status = dialog.querySelector("[role=status]");
  for (const trigger of document.querySelectorAll("[data-pages-share]")) {
    trigger.addEventListener("click", () => {
      address.value = window.location.href;
      status.textContent = "";
      dialog.showModal();
      address.focus();
      address.select();
    });
  }
  dialog.querySelector("[data-share-copy]").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      status.textContent = "Odkaz byl zkopírován.";
    } catch {
      address.focus();
      address.select();
      status.textContent = "Zkopírujte označenou adresu.";
    }
  });
  dialog.querySelector("[data-share-close]").addEventListener("click", () => dialog.close());
})();
