import {
  db, collection, addDoc, onSnapshot, doc, updateDoc,
  getDocs, getDoc, query, where
} from "./firebase-config.js";


let currentRider = null;
let isRiderOnline = true;
let allRiderDeliveredOrders = [];

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getOrderDateString(timestamp) {
  if (!timestamp) return "";
  const dt = new Date(timestamp);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Instant Auto-Login on App Open
const savedSession = JSON.parse(localStorage.getItem("GoNeed_rider_session") || "null");
if (savedSession && savedSession.id) {
  initRiderDashboard(savedSession);
} else {
  document.getElementById("riderAuthScreen").classList.remove("hidden");
}

window.toggleRiderAuth = (mode) => {
  document.getElementById("riderLoginBox").classList.toggle("hidden", mode === "signup");
  document.getElementById("riderSignupBox").classList.toggle("hidden", mode !== "signup");
};

window.riderSignup = async () => {
  const name = document.getElementById("rRegName").value.trim();
  const phone = document.getElementById("rRegPhone").value.replace(/\D/g, "");
  const password = document.getElementById("rRegPass").value.trim();

  if (!name || phone.length !== 10 || !password) {
    alert("Please enter Name, 10-digit Mobile Number, and Password.");
    return;
  }

  const btn = document.getElementById("rRegBtn");
  btn.disabled = true;
  btn.innerText = "Creating...";

  try {
    const q = query(collection(db, "riders"), where("phone", "==", phone));
    const snap = await getDocs(q);
    if (!snap.empty) {
      alert("This mobile number is already registered. Please Login.");
      toggleRiderAuth("login");
      return;
    }

    await addDoc(collection(db, "riders"), {
      name,
      phone,
      password,
      approved: false,
      status: "Pending",
      isOnline: true,
      createdAt: Date.now()
    });

    alert("Account Created! Ask GoNeed Admin to approve your account, then login.");
    toggleRiderAuth("login");
  } catch (err) {
    alert("Error: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "Create Rider Account";
  }
};

window.riderLogin = async () => {
  const phone = document.getElementById("rLoginPhone").value.replace(/\D/g, "");
  const password = document.getElementById("rLoginPass").value.trim();

  if (phone.length !== 10 || !password) {
    alert("Please enter 10-digit Mobile Number and Password.");
    return;
  }

  try {
    const q = query(collection(db, "riders"), where("phone", "==", phone), where("password", "==", password));
    const snap = await getDocs(q);

    if (snap.empty) {
      alert("Invalid Mobile Number or Password.");
      return;
    }

    let riderObj = null;
    snap.forEach(d => { riderObj = { id: d.id, ...d.data() }; });

    const isApproved =
      riderObj.approved === true ||
      riderObj.isApproved === true ||
      (riderObj.status || "").toLowerCase() === "approved";

    if (!isApproved) {
      alert("Your account is waiting for Admin approval.");
      return;
    }

    localStorage.setItem("GoNeed_rider_session", JSON.stringify(riderObj));
    initRiderDashboard(riderObj);
  } catch (err) {
    alert("Login Error: " + err.message);
  }
};

window.riderLogout = () => {
  localStorage.removeItem("GoNeed_rider_session");
  location.reload();
};

window.switchRiderTab = (tab) => {
  document.getElementById("tabLiveOrders").classList.toggle("hidden", tab !== "live");
  document.getElementById("tabMyEarnings").classList.toggle("hidden", tab !== "earnings");
  document.getElementById("navLiveBtn").classList.toggle("active", tab === "live");
  document.getElementById("navEarnBtn").classList.toggle("active", tab === "earnings");
  if (tab === "earnings") {
    renderEarningsBySelectedDate();
  }
};

window.toggleRiderDuty = async () => {
  const sw = document.getElementById("dutyToggleSwitch");
  isRiderOnline = sw ? sw.checked : true;
  const txt = document.getElementById("dutyStatusText");
  txt.innerText = isRiderOnline ? "🟢 You are ONLINE" : "🔴 You are OFFLINE";

  if (currentRider && currentRider.id) {
    updateDoc(doc(db, "riders", currentRider.id), { isOnline: isRiderOnline }).catch(() => {});
  }
};

window.onRiderDateChange = () => {
  renderEarningsBySelectedDate();
};

function playRiderChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [0, 0.2].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(idx === 0 ? 660 : 880, now + offset);
      gain.gain.setValueAtTime(0.22, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.19);
    });
  } catch (e) {}
}
window.showRiderQr = (orderId, amount) => {
  const modal = document.getElementById("riderQrModal");
  if (!modal) {
    alert("QR Modal missing in delivery.html");
    return;
  }

  const exactAmount = Number(amount) || 0;
  const upiId = "piyushgaurav891@oksbi";
  const upiUri = "upi://pay?pa=" + upiId + "&pn=GoNeed&am=" + exactAmount + "&cu=INR";
  const qrHost = "https://" + "api.qrserver." + "com/";
  const qrPath = "v1/create-qr-code/?size=220x220&data=" + encodeURIComponent(upiUri);

  document.getElementById("qrOrderMeta").innerText = "Order #" + orderId.slice(0, 6).toUpperCase();
  document.getElementById("qrAmountText").innerText = "₹" + exactAmount;

  const imgEl = document.getElementById("riderQrImg");
  if (imgEl) {
    imgEl.src = qrHost + qrPath;
  } else {
    const box = document.getElementById("riderQrBox");
    if (box) {
      box.innerHTML = `<img src="${qrHost + qrPath}" alt="UPI QR" style="width:210px; height:210px; border:1px solid #e2e8f0; border-radius:12px; padding:8px; display:block; margin:0 auto;" />`;
    }
  }

  modal.onclick = (e) => {
    if (e.target === modal) window.closeRiderQr();
  };
  modal.classList.remove("hidden");
};

window.closeRiderQr = () => {
  document.getElementById("riderQrModal").classList.add("hidden");
};

function initRiderDashboard(riderObj) {
  currentRider = riderObj;
  document.getElementById("riderAuthScreen").classList.add("hidden");
  document.getElementById("riderDashboard").classList.remove("hidden");
  document.getElementById("dashRiderName").innerText = riderObj.name || "GoNeed Rider";
  document.getElementById("dashRiderPhone").innerText = "+91 " + (riderObj.phone || "");

  const dateInput = document.getElementById("riderHistoryDate");
  if (dateInput && !dateInput.value) {
    dateInput.value = getTodayDateString();
  }

  const seenIds = new Set();
  let firstLoad = true;
  const todayStr = getTodayDateString();

  onSnapshot(collection(db, "orders"), (snap) => {
    let myActive = [];
    let openOrders = [];
    let deliveredList = [];

    snap.forEach((docSnap) => {
      const o = { id: docSnap.id, ...docSnap.data() };
      const orderDateStr = getOrderDateString(o.timestamp);
      const isToday = orderDateStr === todayStr;

      if (firstLoad) {
        seenIds.add(o.id);
      } else if (!seenIds.has(o.id) && !o.riderId && o.status !== "Cancelled" && o.status !== "Delivered") {
        seenIds.add(o.id);
        if (isRiderOnline) playRiderChime();
      }

      if (o.status === "Delivered" && o.riderId === currentRider.id) {
        deliveredList.push(o);
      } else if (o.riderId === currentRider.id && o.status !== "Cancelled") {
        myActive.push(o);
      } else if (!o.riderId && o.status !== "Cancelled" && o.status !== "Delivered" && isToday) {
        openOrders.push(o);
      }
    });

    firstLoad = false;
    myActive.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    openOrders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    deliveredList.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    allRiderDeliveredOrders = deliveredList;

    renderActiveOrders(myActive);
    renderAvailableOrders(openOrders);
    renderEarningsBySelectedDate();
  });
}

function buildOrderCard(o, isMine) {
  const isPaid = (o.paymentInfo || "").toLowerCase().includes("upi") || (o.paymentInfo || "").toLowerCase().includes("paid");
  const shopName = o.shopName || (o.items && o.items[0]?.shopName) || "GoNeed Store";
  const itemsHtml = (o.items || []).map(i => `<div>• <strong>${i.name}</strong> x ${i.qty}</div>`).join("");
   const gHost = "https://" + "www.google." + "com/";
  const mapUrl = o.gpsLink
    ? gHost + "maps?q=" + encodeURIComponent(o.gpsLink)
    : gHost + "maps/search/?api=1&query=" + encodeURIComponent(o.customerAddress || "Nigohan");

  let actionBtn = "";
  if (!isMine) {
    actionBtn = `<button onclick="acceptOrder('${o.id}')" class="btn btn-primary">Accept Delivery</button>`;
  } else if (o.status !== "Out for Delivery") {
    actionBtn = `<button onclick="markPickedUp('${o.id}')" class="btn btn-amber">📦 Mark Picked Up</button>`;
  } else if (isPaid) {
    actionBtn = `<button onclick="completeDelivery('${o.id}', true, ${o.grandTotal})" class="btn btn-dark">✅ Complete Delivery</button>`;
  } else {
    actionBtn = `
      <div style="display:flex; gap:8px;">
        <button onclick="showRiderQr('${o.id}', ${o.grandTotal})" class="btn btn-amber" style="flex:1;">📱 Show QR</button>
        <button onclick="completeDelivery('${o.id}', false, ${o.grandTotal})" class="btn btn-primary" style="flex:1.4;">✅ Delivered</button>
      </div>
    `;
  }

  return `
    <div class="card ${isMine ? 'my-active' : ''}">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>Order #${o.id.slice(0, 6).toUpperCase()}</strong>
        <span class="badge ${isPaid ? 'b-paid' : 'b-cod'}">${isPaid ? 'PAID ONLINE' : 'COLLECT COD ₹' + o.grandTotal}</span>
      </div>
      <div style="margin-top:6px;">
        <span class="badge b-status">${o.status || 'Pending'}</span>
        ${o.shopReady ? `<span class="badge b-paid" style="margin-left:4px;">✓ Food Ready</span>` : ""}
      </div>

      <div class="route-box">
        <div class="route-row">
          <div class="r-lbl">Pickup From</div>
          <div class="r-val">🏪 ${shopName}</div>
        </div>
        <div class="route-row">
          <div class="r-lbl">Deliver To</div>
          <div class="r-val">👤 ${o.customerName || "Customer"}</div>
          <div class="r-addr">📍 ${o.customerAddress || "No address provided"}</div>
        </div>
      </div>

      <div class="items-box">${itemsHtml}</div>

      <div class="action-row">
        <a href="tel:${o.customerPhone}" class="mini-btn m-call">📞 Call Customer</a>
        <a href="${mapUrl}" target="_blank" class="mini-btn m-map">🗺️ Open Map</a>
      </div>

      ${actionBtn}
    </div>
  `;
}

function renderActiveOrders(list) {
  const box = document.getElementById("myActiveOrdersSection");
  if (list.length === 0) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = `<div class="sec-head"><span>🔥 My Active Delivery</span></div>` + list.map(o => buildOrderCard(o, true)).join("");
}

function renderAvailableOrders(list) {
  const box = document.getElementById("availableOrdersList");
  document.getElementById("liveOrderCount").innerText = list.length;

  if (!isRiderOnline) {
    box.innerHTML = `<div class="card" style="text-align:center; color:#64748b;">You are Offline. Turn ON duty switch above to see orders.</div>`;
    return;
  }
  if (list.length === 0) {
    box.innerHTML = `<div class="card" style="text-align:center; color:#64748b;">No pending orders right now.</div>`;
    return;
  }
  box.innerHTML = list.map(o => buildOrderCard(o, false)).join("");
}

function renderEarningsBySelectedDate() {
  const dateInput = document.getElementById("riderHistoryDate");
  const selectedDate = (dateInput && dateInput.value) ? dateInput.value : getTodayDateString();
  const isToday = selectedDate === getTodayDateString();

  const filtered = allRiderDeliveredOrders.filter(o => {
    const orderDate = getOrderDateString(o.deliveredAt || o.timestamp);
    return orderDate === selectedDate;
  });

  document.getElementById("todayDeliveredCount").innerText = filtered.length;
  document.getElementById("deliveredCountLabel").innerText = isToday ? "Delivered Today" : "Delivered on Date";

  const totalVal = filtered.reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0);
  document.getElementById("todayCodTotal").innerText = "₹" + totalVal;
  document.getElementById("deliveredTotalLabel").innerText = isToday ? "Order Value Today" : "Order Value";

  const hist = document.getElementById("deliveredHistoryList");
  if (filtered.length === 0) {
    hist.innerHTML = `<div class="card" style="text-align:center; color:#64748b;">No deliveries completed on ${selectedDate}.</div>`;
    return;
  }
  hist.innerHTML = filtered.map(o => {
    const timeStr = o.deliveredAt || o.timestamp
      ? new Date(o.deliveredAt || o.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "";
    return `
      <div class="card" style="padding:12px 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong>#${o.id.slice(0, 6).toUpperCase()} • ${o.customerName}</strong>
          <strong style="color:#059669;">₹${o.grandTotal}</strong>
        </div>
        <div style="font-size:12px; color:#64748b; margin-top:4px;">${o.customerAddress || ""} ${timeStr ? "• " + timeStr : ""}</div>
      </div>
    `;
  }).join("");
}

window.acceptOrder = async (orderId) => {
  if (!currentRider) return;
  try {
    await updateDoc(doc(db, "orders", orderId), {
      riderId: currentRider.id,
      riderName: currentRider.name || "Rider",
      riderPhone: currentRider.phone || "",
      status: "Accepted"
    });
  } catch (err) {
    alert("Error: " + err.message);
  }
};

window.markPickedUp = async (orderId) => {
  try {
    await updateDoc(doc(db, "orders", orderId), { status: "Out for Delivery" });
  } catch (err) {
    alert("Error: " + err.message);
  }
};

window.completeDelivery = async (orderId, isPaid, amount) => {
  const msg = isPaid
    ? "Confirm order delivered to customer?"
    : "Collect ₹" + amount + " Cash/UPI from customer and confirm delivery?";
  if (!confirm(msg)) return;

  try {
    await updateDoc(doc(db, "orders", orderId), {
      status: "Delivered",
      deliveredAt: Date.now()
    });
  } catch (err) {
    alert("Error: " + err.message);
  }
};


/* Mobile Back Button Step-by-Step Navigation */
(function initRiderBackNav() {
  let backDepth = 0;

  const origSwitchTab = window.switchRiderTab;
  window.switchRiderTab = (tab, fromBack = false) => {
    origSwitchTab(tab);
    if (tab === "earnings" && !fromBack && backDepth === 0) {
      backDepth = 1;
      window.history.pushState({ rStep: "earnings" }, "");
    } else if (tab === "live" && !fromBack && backDepth > 0) {
      backDepth = 0;
    }
  };

  const origShowQr = window.showRiderQr;
  window.showRiderQr = (orderId, amount) => {
    origShowQr(orderId, amount);
    backDepth += 1;
    window.history.pushState({ rStep: "qr" }, "");
  };

  const origToggleAuth = window.toggleRiderAuth;
  window.toggleRiderAuth = (mode, fromBack = false) => {
    origToggleAuth(mode);
    if (mode === "signup" && !fromBack && backDepth === 0) {
      backDepth = 1;
      window.history.pushState({ rStep: "signup" }, "");
    } else if (mode === "login" && !fromBack && backDepth > 0) {
      backDepth = 0;
    }
  };

  window.addEventListener("popstate", () => {
    if (backDepth <= 0) return;
    backDepth = Math.max(0, backDepth - 1);

    const qrModal = document.getElementById("riderQrModal");
    if (qrModal && !qrModal.classList.contains("hidden")) {
      window.closeRiderQr();
      return;
    }

    const earnTab = document.getElementById("tabMyEarnings");
    if (earnTab && !earnTab.classList.contains("hidden")) {
      window.switchRiderTab("live", true);
      return;
    }

    const signupBox = document.getElementById("riderSignupBox");
    if (signupBox && !signupBox.classList.contains("hidden")) {
      window.toggleRiderAuth("login", true);
    }
  });
})();
