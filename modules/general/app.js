(() => {
  const form = document.getElementById("wasteForm");
  const reporterInput = document.getElementById("reporterInput");
  const reporterDropdown = document.getElementById("reporterDropdown");
  const collectDateInput = document.getElementById("collectDate");
  const timeInInput = document.getElementById("timeIn");
  const timeOutInput = document.getElementById("timeOut");
  const weightBeforeInput = document.getElementById("weightBefore");
  const weightAfterInput = document.getElementById("weightAfter");
  const weightDiffInput = document.getElementById("weightDiff");

  const photoBeforeInput = document.getElementById("photoBefore");
  const photoAfterInput = document.getElementById("photoAfter");
  const photoBeforeName = document.getElementById("photoBeforeName");
  const photoAfterName = document.getElementById("photoAfterName");
  const photoBeforeStatus = document.getElementById("photoBeforeStatus");
  const photoAfterStatus = document.getElementById("photoAfterStatus");

  const submitBtn = document.getElementById("submitBtn");
  const successModal = document.getElementById("successModal");
  const resetFormBtn = document.getElementById("resetFormBtn");
  const closeModalBtn = document.getElementById("closeModalBtn");

  let compressedBefore = null;
  let compressedAfter = null;
  let isSubmittedAndLocked = false;
  let activeSuggestionIndex = -1;

  // --- วันที่ปัจจุบัน (YYYY-MM-DD ตามเวลาท้องถิ่น) ---
  function getTodayLocalISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  // --- คำนวณน้ำหนักจริงอัตโนมัติ: แสดงต่อเมื่อกรอกครบทั้ง "ก่อนเก็บ" และ "หลังเก็บ" ---
  function updateWeightDiff() {
    const beforeRaw = weightBeforeInput.value.trim();
    const afterRaw = weightAfterInput.value.trim();

    if (beforeRaw === "" || afterRaw === "") {
      weightDiffInput.value = "";
      return;
    }

    const beforeNum = parseFloat(beforeRaw);
    const afterNum = parseFloat(afterRaw);

    if (Number.isNaN(beforeNum) || Number.isNaN(afterNum)) {
      weightDiffInput.value = "";
      return;
    }

    const diff = beforeNum - afterNum;
    weightDiffInput.value = String(Number(diff.toFixed(4)));
  }

  // --- ค้นหาชื่อที่มีตัวอักษรขึ้นต้นตามที่พิมพ์ ---
  function renderReporterSuggestions() {
    if (isSubmittedAndLocked) return;

    const query = reporterInput.value.trim();
    activeSuggestionIndex = -1;

    if (!query) {
      reporterDropdown.innerHTML = "";
      reporterDropdown.hidden = true;
      return;
    }

    const matches = (APP_CONFIG.REPORTERS || []).filter((name) =>
      name.startsWith(query)
    );

    if (matches.length === 0) {
      reporterDropdown.innerHTML = "";
      reporterDropdown.hidden = true;
      return;
    }

    reporterDropdown.innerHTML = matches
      .map(
        (name, idx) =>
          `<li class="autocomplete-item" role="option" data-index="${idx}" data-name="${escapeHtml(name)}">${escapeHtml(name)}</li>`
      )
      .join("");
    reporterDropdown.hidden = false;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function selectReporter(name) {
    reporterInput.value = name;
    reporterDropdown.innerHTML = "";
    reporterDropdown.hidden = true;
  }

  reporterInput.addEventListener("input", renderReporterSuggestions);
  reporterInput.addEventListener("focus", renderReporterSuggestions);

  reporterInput.addEventListener("keydown", (e) => {
    const items = reporterDropdown.querySelectorAll(".autocomplete-item");
    if (reporterDropdown.hidden || items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeSuggestionIndex = (activeSuggestionIndex + 1) % items.length;
      highlightItem(items);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeSuggestionIndex =
        (activeSuggestionIndex - 1 + items.length) % items.length;
      highlightItem(items);
    } else if (e.key === "Enter" && activeSuggestionIndex >= 0) {
      e.preventDefault();
      selectReporter(items[activeSuggestionIndex].dataset.name);
    } else if (e.key === "Escape") {
      reporterDropdown.hidden = true;
    }
  });

  function highlightItem(items) {
    items.forEach((el, idx) => {
      el.classList.toggle("active", idx === activeSuggestionIndex);
    });
  }

  reporterDropdown.addEventListener("click", (e) => {
    const item = e.target.closest(".autocomplete-item");
    if (item) {
      selectReporter(item.dataset.name);
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".autocomplete-wrapper")) {
      reporterDropdown.hidden = true;
    }
  });

  // --- บีบอัดรูปภาพให้เล็กที่สุดและไม่เกิน 1 MB ---
  function loadImageElement(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function canvasToBlob(canvas, quality) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
    });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function compressImageUnder1MB(file) {
    const maxBytes = APP_CONFIG.MAX_IMAGE_BYTES || 1024 * 1024;
    const img = await loadImageElement(file);

    let targetWidth = img.naturalWidth || img.width;
    let targetHeight = img.naturalHeight || img.height;
    const maxStartDim = 1600;

    if (targetWidth > maxStartDim || targetHeight > maxStartDim) {
      const scale = Math.min(maxStartDim / targetWidth, maxStartDim / targetHeight);
      targetWidth = Math.max(1, Math.round(targetWidth * scale));
      targetHeight = Math.max(1, Math.round(targetHeight * scale));
    }

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    let bestBlob = null;
    let quality = 0.75;

    for (let attempt = 0; attempt < 10; attempt++) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      ctx.clearRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      const blob = await canvasToBlob(canvas, quality);
      if (blob) {
        bestBlob = blob;
        if (blob.size <= maxBytes && quality <= 0.65) {
          break;
        }
      }

      if (quality > 0.35) {
        quality = Math.max(0.35, Number((quality - 0.15).toFixed(2)));
      } else {
        targetWidth = Math.max(480, Math.round(targetWidth * 0.75));
        targetHeight = Math.max(480, Math.round(targetHeight * 0.75));
      }
    }

    if (!bestBlob) {
      throw new Error("ไม่สามารถบีบอัดรูปภาพได้");
    }

    const base64 = await blobToBase64(bestBlob);
    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";

    return {
      fileName: `${baseName}.jpg`,
      mimeType: "image/jpeg",
      base64,
      sizeBytes: bestBlob.size
    };
  }

  function formatKB(bytes) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  async function handlePhotoChange(inputEl, nameEl, statusEl, setter) {
    const file = inputEl.files && inputEl.files[0];
    if (!file) {
      nameEl.textContent = "ยังไม่ได้เลือกไฟล์";
      statusEl.hidden = true;
      setter(null);
      return;
    }

    nameEl.textContent = file.name;
    statusEl.hidden = false;
    statusEl.textContent = "กำลังบีบอัดรูปภาพ...";

    try {
      const compressed = await compressImageUnder1MB(file);
      setter(compressed);
      statusEl.textContent = `บีบอัดแล้ว: ${formatKB(compressed.sizeBytes)} (ไม่เกิน 1 MB)`;
    } catch (err) {
      setter(null);
      statusEl.textContent = "บีบอัดรูปไม่สำเร็จ กรุณาเลือกรูปใหม่อีกครั้ง";
    }
  }

  photoBeforeInput.addEventListener("change", () =>
    handlePhotoChange(photoBeforeInput, photoBeforeName, photoBeforeStatus, (v) => {
      compressedBefore = v;
    })
  );

  photoAfterInput.addEventListener("change", () =>
    handlePhotoChange(photoAfterInput, photoAfterName, photoAfterStatus, (v) => {
      compressedAfter = v;
    })
  );

  /// --- รีเซตช่องข้อมูลในฟอร์ม ---
  function clearFormFields() {
    form.reset();
    compressedBefore = null;
    compressedAfter = null;
    photoBeforeName.textContent = "ยังไม่ได้เลือกไฟล์";
    photoAfterName.textContent = "ยังไม่ได้เลือกไฟล์";
    photoBeforeStatus.hidden = true;
    photoBeforeStatus.textContent = "";
    photoAfterStatus.hidden = true;
    photoAfterStatus.textContent = "";
    reporterDropdown.innerHTML = "";
    reporterDropdown.hidden = true;

    collectDateInput.value = getTodayLocalISO();
    timeInInput.value = "";
    timeOutInput.value = "";
    weightDiffInput.value = "";
  }

  let popupHideTimer = null;

  // --- ส่งข้อมูลเบื้องหลังไปยัง Google Apps Script ---
  function dispatchToGoogleSheetInBackground(payload) {
    const endpoint = (APP_CONFIG.APPS_SCRIPT_WEB_APP_URL || "").trim();
    if (!endpoint || endpoint.includes("YOUR_DEPLOYMENT_ID")) {
      console.warn("ยังไม่ได้ตั้งค่า APPS_SCRIPT_WEB_APP_URL ใน config.js");
      return;
    }

    const formData = new FormData();
    formData.append("payload", JSON.stringify(payload));

    fetch(endpoint, {
      method: "POST",
      mode: "no-cors",
      body: formData
    }).catch((err) => {
      console.error("Background dispatch error:", err);
    });
  }

  // --- กดบันทึก: ส่งเบื้องหลัง + หน่วง 3 วินาทีแล้วเด้ง Popup ---
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (isSubmittedAndLocked) return;

    updateWeightDiff();

    const payload = {
      submittedAt: new Date().toISOString(),
      reporter: reporterInput.value.trim(),
      collectDate: collectDateInput.value,
      timeIn: timeInInput.value,
      timeOut: timeOutInput.value,
      weightBefore: weightBeforeInput.value.trim(),
      weightAfter: weightAfterInput.value.trim(),
      weightDiff: weightDiffInput.value.trim(),
      photoBefore: compressedBefore,
      photoAfter: compressedAfter
    };

    isSubmittedAndLocked = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังบันทึกข้อมูล...";

    dispatchToGoogleSheetInBackground(payload);

    if (popupHideTimer) {
      clearTimeout(popupHideTimer);
    }

    setTimeout(() => {
      clearFormFields();
      successModal.hidden = false;
      isSubmittedAndLocked = false;
      submitBtn.disabled = false;
      submitBtn.textContent = "บันทึกข้อมูล";

      popupHideTimer = setTimeout(() => {
        successModal.hidden = true;
      }, 2000);
    }, 3000);
  });

  // คลิกพื้นที่ด้านนอกกล่อง Popup เพื่อปิดได้ทันที
  successModal.addEventListener("click", (e) => {
    if (e.target === successModal) {
      successModal.hidden = true;
    }
  });

  weightBeforeInput.addEventListener("input", updateWeightDiff);
  weightAfterInput.addEventListener("input", updateWeightDiff);

  // เริ่มต้นค่าฟอร์มเมื่อเปิดหน้าเว็บ
  collectDateInput.value = getTodayLocalISO();
  timeInInput.value = "";
  timeOutInput.value = "";
  updateWeightDiff();
})();