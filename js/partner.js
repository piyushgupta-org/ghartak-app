import {
  db, collection, addDoc, onSnapshot, doc, updateDoc,
  getDocs, query, where, setDoc, getDoc
} from "./firebase-config.js";

let currentPartner = null;
let currentShopDocId = null;
let currentShopData = null;
let otpCountdownTimer = null;

let currentAuthMode = "login";

window.setPartnerAuthMode = (mode) => {
  currentAuthMode = mode;
  const regFields = document.getElementById("regDetailsFields");
  const tabLogin = document.getElementById("tabLoginMode");
  const tabSignup = document.getElementById("tabSignupMode");
  const verifyBtn = document.getElementById("verifyOtpBtn");

  if (mode === "signup") {
    regFields.classList.remove("hidden");
    tabSignup.classList.add("active");
    tabLogin.classList.remove("active");
    if (verifyBtn) verifyBtn.innerText = "Verify & Register Shop";
  } else {
    regFields.classList.add("hidden");
    tabLogin.classList.add("active");
    tabSignup.classList.remove("active");
    if (verifyBtn) verifyBtn.innerText = "Verify & Open Dashboard";
  }
};


// Mobile Back Button Support for Tabs
window.addEventListener("popstate", () => {
  const menuTab = document.getElementById("tabMenuView");
  const payoutsTab = document.getElementById("tabPayoutsView");
  if ((menuTab && !menuTab.classList.contains("hidden")) || (payoutsTab && !payoutsTab.classList.contains("hidden"))) {
    switchPartnerTab("orders", true);
  }
});

// Setup 6-digit OTP boxes auto-focus & backspace navigation
(function initOtpBoxes() {
  const boxes = document.querySelectorAll("#otpDigitInputs .otp-digit");
  boxes.forEach((box, idx) => {
    box.addEventListener("input", (e) => {
      const val = e.target.value.replace(/\D/g, "");
      e.target.value = val ? val[0] : "";
      if (val && idx < boxes.length - 1) {
        boxes[idx + 1].focus();
      }
    });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !e.target.value && idx > 0) {
        boxes[idx - 1].focus();
      }
    });
  });
})();

function startOtpTimer() {
  const timerEl = document.getElementById("otpTimerText");
  const sendBtn = document.getElementById("sendOtpBtn");
  let seconds = 35;
  if (sendBtn) sendBtn.disabled = true;
  clearInterval(otpCountdownTimer);

  otpCountdownTimer = setInterval(() => {
    seconds--;
    if (seconds > 0) {
      if (timerEl) timerEl.innerText = `Resend in ${seconds}s`;
    } else {
      clearInterval(otpCountdownTimer);
      if (timerEl) timerEl.innerText = "Didn't receive OTP? Click Resend OTP.";
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.innerText = "Resend OTP";
      }
    }
  }, 1000);
}

window.sendPartnerOTP = async () => {
  const rawPhone = document.getElementById("pPhoneInput").value.replace(/\D/g, "");
  if (rawPhone.length !== 10) {
    alert("Please enter a valid 10-digit mobile number.");
    return;
  }

  const sendBtn = document.getElementById("sendOtpBtn");
  sendBtn.disabled = true;
  sendBtn.innerText = "Sending...";

  try {
    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = Date.now() + 5 * 60 * 1000;

    await setDoc(doc(db, "partner_otps", rawPhone), {
      otp: otpCode,
      expiresAt: expiresAt,
      createdAt: Date.now()
    });

    document.getElementById("otpVerifyBox").classList.remove("hidden");
    sendBtn.innerText = "✓ OTP Sent";
    startOtpTimer();

    const firstBox = document.querySelector("#otpDigitInputs .otp-digit");
    if (firstBox) firstBox.focus();

    const msg = `Your GoNeed Partner verification OTP is: *${otpCode}*\n\nValid for 5 minutes.`;
    const waHost = "https://" + "api.whatsapp." + "com/";
    const waPath = "send?phone=91" + rawPhone + "&text=" + encodeURIComponent(msg);
    window.location.href = waHost + waPath;
  } catch (err) {
    alert("Error generating OTP: " + err.message);
    sendBtn.disabled = false;
    sendBtn.innerText = "Send OTP";
  }
};

window.verifyPartnerOTP = async () => {
  const rawPhone = document.getElementById("pPhoneInput").value.replace(/\D/g, "");
  const boxes = document.querySelectorAll("#otpDigitInputs .otp-digit");
  const enteredCode = Array.from(boxes).map(b => b.value.trim()).join("");

  if (enteredCode.length !== 6) {
    alert("Please enter all 6 digits of the WhatsApp OTP.");
    return;
  }

  const verifyBtn = document.getElementById("verifyOtpBtn");
  verifyBtn.disabled = true;
  verifyBtn.innerText = "Verifying...";

  try {
    const otpSnap = await getDoc(doc(db, "partner_otps", rawPhone));
    if (!otpSnap.exists()) {
      alert("OTP not found. Please click Send OTP again.");
      verifyBtn.disabled = false;
      verifyBtn.innerText = "Verify & Continue";
      return;
    }

    const otpData = otpSnap.data();
    if (Date.now() > otpData.expiresAt) {
      alert("OTP has expired. Please request a new OTP.");
      verifyBtn.disabled = false;
      verifyBtn.innerText = "Verify & Continue";
      return;
    }

    if (otpData.otp !== enteredCode) {
      alert("Incorrect OTP. Please check your WhatsApp message and try again.");
      verifyBtn.disabled = false;
      verifyBtn.innerText = "Verify & Continue";
      return;
    }

    const q = query(collection(db, "partners"), where("phone", "==", rawPhone));
    const snap = await getDocs(q);

    if (!snap.empty) {
      let partnerObj = null;
      snap.forEach(d => { partnerObj = { id: d.id, ...d.data() }; });

      if (!partnerObj.approved || !partnerObj.shopId) {
        alert("WhatsApp OTP Verified! Your shop account is pending Admin approval & shop linking.");
        verifyBtn.disabled = false;
        verifyBtn.innerText = "Verify & Continue";
        return;
      }

      localStorage.setItem("GoNeed_partner_session", JSON.stringify(partnerObj));
      initPartnerDashboard(partnerObj);
    } else {
      const ownerName = document.getElementById("pRegOwner").value.trim();
      const shopName = document.getElementById("pRegShopName").value.trim();
      const category = document.getElementById("pRegCategory").value;

      if (!ownerName || !shopName) {
        alert("New Shop: Please fill Owner Name and Shop Name above, then click Verify again.");
        verifyBtn.disabled = false;
        verifyBtn.innerText = "Verify & Continue";
        return;
      }

      await addDoc(collection(db, "partners"), {
        ownerName,
        shopName,
        category,
        phone: rawPhone,
        verifiedOtp: true,
        approved: false,
        shopId: "",
        createdAt: Date.now()
      });

      alert("OTP Verified & Shop Registered! Please ask GoNeed Admin to approve and link your shop.");
      verifyBtn.disabled = false;
      verifyBtn.innerText = "Verify & Continue";
    }
  } catch (err) {
    alert("Verification Error: " + err.message);
    verifyBtn.disabled = false;
    verifyBtn.innerText = "Verify & Continue";
  }
};

window.partnerLogout = () => {
  localStorage.removeItem("GoNeed_partner_session");
  location.reload();
};

window.switchPartnerTab = (tabName, fromPop = false) => {
  const ordersView = document.getElementById("tabOrdersView");
  const menuView = document.getElementById("tabMenuView");
  const payoutsView = document.getElementById("tabPayoutsView");

  const navOrders = document.getElementById("pNavOrders");
  const navMenu = document.getElementById("pNavMenu");
  const navPayouts = document.getElementById("pNavPayouts");

  [ordersView, menuView, payoutsView].forEach(el => el.classList.add("hidden"));
  [navOrders, navMenu, navPayouts].forEach(el => el.classList.remove("active"));

  if (tabName === "menu") {
    menuView.classList.remove("hidden");
    navMenu.classList.add("active");
    if (!fromPop) window.history.pushState({ pTab: "menu" }, "");
  } else if (tabName === "payouts") {
    payoutsView.classList.remove("hidden");
    navPayouts.classList.add("active");
    if (!fromPop) window.history.pushState({ pTab: "payouts" }, "");
  } else {
    ordersView.classList.remove("hidden");
    navOrders.classList.add("active");
  }
};

function initPartnerDashboard(partnerObj) {
  currentPartner = partnerObj;
  currentShopDocId = partnerObj.shopId;

  document.getElementById("partnerAuthScreen").classList.add("hidden");
  document.getElementById("partnerDashboard").classList.remove("hidden");
  document.getElementById("dashOwnerPhone").innerText = partnerObj.ownerName + " • +91 " + partnerObj.phone;

  onSnapshot(doc(db, "shops", currentShopDocId), (docSnap) => {
    if (!docSnap.exists()) return;
    currentShopData = { id: docSnap.id, ...docSnap.data() };

    document.getElementById("dashShopName").innerText = currentShopData.name || partnerObj.shopName;
    document.getElementById("shopTimingLabel").innerText = currentShopData.shopTimings || "08:00 AM - 10:00 PM";

    const timingInput = document.getElementById("editShopTiming");
    if (timingInput && !timingInput.value) {
      timingInput.value = currentShopData.shopTimings || "08:00 AM - 10:00 PM";
    }
    const delInput = document.getElementById("editDeliveryTime");
    if (delInput && !delInput.value) {
      delInput.value = currentShopData.deliveryTime || "20-25 mins";
    }

    updateShopStatusUI(currentShopData.isOpen !== false);
    renderPartnerMenu(currentShopData.menu || []);
    listenToShopOrders(currentShopData.name);
  });
}

function updateShopStatusUI(isOpen) {
  const label = document.getElementById("shopStatusLabel");
  const sub = document.getElementById("shopAcceptingSub");
  const sw = document.getElementById("shopOpenSwitch");

  if (sw) sw.checked = isOpen;
  if (isOpen) {
    label.innerText = "Shop is OPEN";
    label.style.color = "#059669";
    sub.innerText = "● Currently accepting orders";
    sub.style.color = "#059669";
  } else {
    label.innerText = "Shop is CLOSED";
    label.style.color = "#dc2626";
    sub.innerText = "● Not accepting new orders";
    sub.style.color = "#dc2626";
  }
}

window.toggleShopStatus = async () => {
  if (!currentShopDocId) return;
  const sw = document.getElementById("shopOpenSwitch");
  const nextState = sw ? sw.checked : true;
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), {
      isOpen: nextState
    });
  } catch (err) {
    alert("Error updating shop status: " + err.message);
  }
};

let ordersUnsubscribe = null;
function listenToShopOrders(shopName) {
  if (ordersUnsubscribe) return;
  const ordersListEl = document.getElementById("partnerOrdersList");

  ordersUnsubscribe = onSnapshot(collection(db, "orders"), (snap) => {
    let shopOrders = [];
    let todaySales = 0;
    let todayCount = 0;
    let allTimeDeliveredSales = 0;
    const todayStr = new Date().toDateString();

    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const items = data.items || [];
      const matchingItems = items.filter(i => (i.shopName || "").toLowerCase() === (shopName || "").toLowerCase());

      if (matchingItems.length > 0) {
        const shopSubTotal = matchingItems.reduce((sum, i) => sum + ((Number(i.price) || 0) * (Number(i.qty) || 1)), 0);
        const orderDateStr = data.timestamp ? new Date(data.timestamp).toDateString() : "";

        if (orderDateStr === todayStr && data.status !== "Cancelled") {
          todayCount++;
          todaySales += shopSubTotal;
        }
        if (data.status === "Delivered") {
          allTimeDeliveredSales += shopSubTotal;
        }

        shopOrders.push({
          id: docSnap.id,
          ...data,
          matchingItems,
          shopSubTotal
        });
      }
    });

    document.getElementById("pTodayOrdersCount").innerText = todayCount;
    document.getElementById("pTodaySalesTotal").innerText = "₹" + todaySales;
    const allTimeEl = document.getElementById("pAllTimeSales");
    if (allTimeEl) allTimeEl.innerText = "₹" + allTimeDeliveredSales;

    if (shopOrders.length === 0) {
      ordersListEl.innerHTML = "<div class='card' style='text-align:center; color:#64748b; font-size:13px;'>No orders for your shop yet.</div>";
      return;
    }

    shopOrders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    ordersListEl.innerHTML = shopOrders.map(o => {
      const itemsHtml = o.matchingItems.map(i => `<div>• <strong>${i.name}</strong> x ${i.qty} (₹${i.price * i.qty})</div>`).join("");
      const timeText = o.timestamp ? new Date(o.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "";
      return `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <strong>Order #${o.id.slice(0, 6).toUpperCase()}</strong>
            <span class="pill-stock ${o.status === 'Delivered' ? 'pill-in' : 'pill-out'}">${o.status}</span>
          </div>
          <div style="font-size:12px; color:#64748b; margin-bottom:8px;">Customer: ${o.customerName} • ${timeText}</div>
          <div style="font-size:13px; background:#f8fafc; padding:10px; border-radius:10px; margin-bottom:10px;">
            ${itemsHtml}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color:#083b27; font-size:15px;">Your Total: ₹${o.shopSubTotal}</strong>
            ${o.status === "Pending"
              ? `<button onclick="acceptShopOrder('${o.id}')" class="btn btn-green" style="padding:7px 12px; font-size:12px;">Accept Order</button>`
              : ((o.status === "Preparing" || o.status === "Accepted") && !o.shopReady
                ? `<button onclick="markOrderReady('${o.id}')" class="btn btn-amber" style="padding:7px 12px; font-size:12px;">Mark Order Ready</button>`
                : (o.shopReady ? `<span style="font-size:12px; color:#059669; font-weight:700;">✓ Marked Ready</span>` : ""))}
          </div>
        </div>
      `;
    }).join("");
  });
}

window.acceptShopOrder = async (orderId) => {
  try {
    await updateDoc(doc(db, "orders", orderId), { status: "Preparing" });
  } catch (err) {
    alert("Error: " + err.message);
  }
};

window.markOrderReady = async (orderId) => {
  try {
    await updateDoc(doc(db, "orders", orderId), { shopReady: true });
  } catch (err) {
    alert("Error: " + err.message);
  }
};

let cachedMenuList = [];

function renderPartnerMenu(menuList) {
  cachedMenuList = menuList || [];
  filterPartnerMenu();
}

window.filterPartnerMenu = () => {
  const container = document.getElementById("partnerMenuList");
  const searchInput = document.getElementById("partnerMenuSearch");
  if (!container) return;

  const queryText = searchInput ? searchInput.value.toLowerCase().trim() : "";

  if (cachedMenuList.length === 0) {
    container.innerHTML = "<p style='color:#64748b; font-size:13px;'>No items in your menu yet. Add one above!</p>";
    return;
  }

  const filtered = cachedMenuList
    .map((item, originalIdx) => ({ ...item, originalIdx }))
    .filter(item => item.name.toLowerCase().includes(queryText));

  if (filtered.length === 0) {
    container.innerHTML = "<p style='color:#64748b; font-size:13px;'>No matching items found.</p>";
    return;
  }

  container.innerHTML = filtered.map(item => {
    const inStock = item.inStock !== false;
    return `
      <div class="item-row">
        <div style="flex:1; padding-right:8px;">
          <div style="font-weight:700; font-size:14px; color:#0f172a;">${item.name}</div>
          <div style="font-size:12px; color:#64748b; margin-top:2px;">₹${item.price}</div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <button onclick="toggleItemStock(${item.originalIdx})" class="pill-stock ${inStock ? 'pill-in' : 'pill-out'}">
            ${inStock ? '● In Stock' : '● Out of Stock'}
          </button>
          <button onclick="editItemPrice(${item.originalIdx})" title="Edit Price" style="background:#f1f5f9; border:none; border-radius:8px; padding:6px 8px; font-size:13px; cursor:pointer;">✏️</button>
          <button onclick="deleteShopMenuItem(${item.originalIdx})" title="Delete" style="background:#fee2e2; color:#dc2626; border:none; border-radius:8px; padding:6px 8px; font-size:12px; font-weight:700; cursor:pointer;">✕</button>
        </div>
      </div>
    `;
  }).join("");
};

window.addShopMenuItem = async () => {
  if (!currentShopDocId || !currentShopData) return;
  const name = document.getElementById("newItemName").value.trim();
  const price = Number(document.getElementById("newItemPrice").value);
  const desc = document.getElementById("newItemDesc").value.trim();

  if (!name || !price || price <= 0) {
    alert("Please enter a valid item name and price.");
    return;
  }

  const updatedMenu = [...(currentShopData.menu || [])];
  updatedMenu.push({
    id: "item_" + Date.now(),
    name,
    price,
    desc,
    inStock: true
  });

  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { menu: updatedMenu });
    document.getElementById("newItemName").value = "";
    document.getElementById("newItemPrice").value = "";
    document.getElementById("newItemDesc").value = "";
    alert("Item added to menu!");
  } catch (err) {
    alert("Error adding item: " + err.message);
  }
};

window.editItemPrice = async (index) => {
  if (!currentShopDocId || !currentShopData) return;
  const updatedMenu = [...(currentShopData.menu || [])];
  const item = updatedMenu[index];
  if (!item) return;

  const newPriceStr = prompt(`Enter new price (₹) for ${item.name}:`, item.price);
  if (newPriceStr === null) return;
  const newPrice = Number(newPriceStr);
  if (!newPrice || newPrice <= 0) {
    alert("Please enter a valid price.");
    return;
  }

  updatedMenu[index] = { ...item, price: newPrice };
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { menu: updatedMenu });
  } catch (err) {
    alert("Error updating price: " + err.message);
  }
};

window.toggleItemStock = async (index) => {
  if (!currentShopDocId || !currentShopData) return;
  const updatedMenu = [...(currentShopData.menu || [])];
  const item = updatedMenu[index];
  if (!item) return;

  const currentlyInStock = item.inStock !== false;
  updatedMenu[index] = { ...item, inStock: !currentlyInStock };
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { menu: updatedMenu });
  } catch (err) {
    alert("Error updating stock: " + err.message);
  }
};

window.deleteShopMenuItem = async (index) => {
  if (!currentShopDocId || !currentShopData) return;
  const updatedMenu = [...(currentShopData.menu || [])];
  const item = updatedMenu[index];
  if (!item) return;

  if (!confirm(`Delete "${item.name}" from menu?`)) return;
  updatedMenu.splice(index, 1);
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { menu: updatedMenu });
  } catch (err) {
    alert("Error deleting item: " + err.message);
  }
};

window.saveShopSettings = async () => {
  if (!currentShopDocId) return;
  const shopTimings = document.getElementById("editShopTiming").value.trim() || "08:00 AM - 10:00 PM";
  const deliveryTime = document.getElementById("editDeliveryTime").value.trim() || "20-25 mins";
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), {
      shopTimings,
      deliveryTime
    });
    alert("Shop info saved!");
  } catch (err) {
    alert("Error saving info: " + err.message);
  }
};

// Auto-login if session exists
window.addEventListener("DOMContentLoaded", () => {
  const saved = JSON.parse(localStorage.getItem("GoNeed_partner_session") || "null");
  if (saved && saved.id && saved.shopId) {
    initPartnerDashboard(saved);
  }
});

/* =========================================================
   PARTNER NEW ORDER ALERT TONE & MOBILE NOTIFICATION
   ========================================================= */
(function initPartnerOrderAlerts() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  document.addEventListener("click", () => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, { once: true });

  function playPartnerBell() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      [0, 0.22, 0.44].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, now + offset);
        gain.gain.setValueAtTime(0.25, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.19);
      });
    } catch (e) {}
  }

  async function notifyPartner(title, bodyText) {
    playPartnerBell();
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        reg.showNotification(title, {
          body: bodyText,
          icon: "/partner.png",
          badge: "/partner.png",
          vibrate: [300, 100, 300]
        });
      }
    } catch (e) {}
  }

  const seenOrderIds = new Set();
  let initialScanDone = false;

  onSnapshot(collection(db, "orders"), (snap) => {
    const saved = JSON.parse(localStorage.getItem("GoNeed_partner_session") || "null");
    if (!saved || !saved.shopName) return;
    const myShopName = (currentShopData && currentShopData.name) || saved.shopName;

    snap.forEach((docSnap) => {
      const id = docSnap.id;
      const o = docSnap.data();
      const items = o.items || [];
      const myItems = items.filter(i => (i.shopName || "").toLowerCase() === myShopName.toLowerCase());

      if (myItems.length === 0) return;

      if (!initialScanDone) {
        seenOrderIds.add(id);
        return;
      }

      if (!seenOrderIds.has(id) && o.status !== "Cancelled") {
        seenOrderIds.add(id);
        const shopTotal = myItems.reduce((s, i) => s + ((Number(i.price) || 0) * (Number(i.qty) || 1)), 0);
        notifyPartner(
          "New Order Received! 🔔",
          `Order #${id.slice(0, 6).toUpperCase()} • ₹${shopTotal} (${myItems.length} Items) — Tap to accept.`
        );
      }
    });

    initialScanDone = true;
  });
})();
