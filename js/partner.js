import {
  db, collection, addDoc, onSnapshot, doc, updateDoc,
  getDocs, query, where, setDoc, getDoc
} from "./firebase-config.js";

let currentPartner = null;
let currentShopDocId = null;
let currentShopData = null;

window.addEventListener("popstate", () => {
  const menuTab = document.getElementById("tabMenuView");
  if (menuTab && !menuTab.classList.contains("hidden")) {
    switchPartnerTab("orders", true);
  }
});

window.togglePartnerAuth = (mode) => {
  const loginBox = document.getElementById("partnerLoginBox");
  const signupBox = document.getElementById("partnerSignupBox");
  if (mode === "signup") {
    loginBox.classList.add("hidden");
    signupBox.classList.remove("hidden");
  } else {
    signupBox.classList.add("hidden");
    loginBox.classList.remove("hidden");
  }
};

window.sendPartnerOTP = async () => {
  const rawPhone = document.getElementById("pRegPhone").value.replace(/\D/g, "");
  if (rawPhone.length !== 10) {
    alert("Please enter a valid 10-digit mobile number.");
    return;
  }

  const sendBtn = document.getElementById("sendOtpBtn");
  sendBtn.disabled = true;
  sendBtn.innerText = "Sending...";

  try {
    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    await setDoc(doc(db, "partner_otps", rawPhone), {
      otp: otpCode,
      expiresAt: Date.now() + 5 * 60 * 1000
    });

    document.getElementById("otpInputRow").classList.remove("hidden");
    sendBtn.innerText = "✓ Sent";
    setTimeout(() => {
      sendBtn.disabled = false;
      sendBtn.innerText = "Resend";
    }, 25000);

    const msg = `Your GoNeed Partner registration OTP is: *${otpCode}*\n\nValid for 5 minutes.`;
    const waHost = "https://" + "api.whatsapp." + "com/";
    const waPath = "send?phone=91" + rawPhone + "&text=" + encodeURIComponent(msg);
    window.location.href = waHost + waPath;
  } catch (err) {
    alert("Error sending OTP: " + err.message);
    sendBtn.disabled = false;
    sendBtn.innerText = "Send OTP";
  }
};
window.partnerSignup = async () => {
  const ownerName = document.getElementById("pRegOwner").value.trim();
  const shopName = document.getElementById("pRegShopName").value.trim();
  const phone = document.getElementById("pRegPhone").value.replace(/\D/g, "");
  const enteredOtp = document.getElementById("pRegOtp").value.trim();
  const password = document.getElementById("pRegPass").value.trim();

  if (!ownerName || !shopName || phone.length !== 10 || !password) {
    alert("Please fill Owner Name, Shop Name, 10-digit Mobile Number, and Password.");
    return;
  }
  if (enteredOtp.length !== 6) {
    alert("Please click Send OTP and enter the 6-digit WhatsApp OTP.");
    return;
  }

  const btn = document.getElementById("regSubmitBtn");
  btn.disabled = true;
  btn.innerText = "Verifying...";

  try {
    const otpSnap = await getDoc(doc(db, "partner_otps", phone));
    if (!otpSnap.exists() || otpSnap.data().otp !== enteredOtp || Date.now() > otpSnap.data().expiresAt) {
      alert("Invalid or expired WhatsApp OTP. Please check and try again.");
      btn.disabled = false;
      btn.innerText = "Verify OTP & Create Account";
      return;
    }

    const q = query(collection(db, "partners"), where("phone", "==", phone));
    const existing = await getDocs(q);
    if (!existing.empty) {
      alert("This mobile number is already registered. Please Login.");
      togglePartnerAuth("login");
      btn.disabled = false;
      btn.innerText = "Verify OTP & Create Account";
      return;
    }

    await addDoc(collection(db, "partners"), {
      ownerName,
      shopName,
      phone,
      password,
      verifiedOtp: true,
      approved: false,
      shopId: "",
      createdAt: Date.now()
    });

    alert("Account Created! Please ask GoNeed Admin to approve and link your shop, then login with your Mobile Number & Password.");
    togglePartnerAuth("login");
  } catch (err) {
    alert("Error: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "Verify OTP & Create Account";
  }
};

window.partnerLogin = async () => {
  const phone = document.getElementById("pLoginPhone").value.replace(/\D/g, "");
  const password = document.getElementById("pLoginPass").value.trim();

  if (phone.length !== 10 || !password) {
    alert("Please enter your 10-digit Mobile Number and Password.");
    return;
  }

  try {
    const q = query(collection(db, "partners"), where("phone", "==", phone), where("password", "==", password));
    const snap = await getDocs(q);

    if (snap.empty) {
      alert("Invalid Mobile Number or Password.");
      return;
    }

    let partnerObj = null;
    snap.forEach(d => { partnerObj = { id: d.id, ...d.data() }; });

    if (!partnerObj.approved || !partnerObj.shopId) {
      alert("Your account is pending Admin approval & shop linking.");
      return;
    }

    localStorage.setItem("GoNeed_partner_session", JSON.stringify(partnerObj));
    initPartnerDashboard(partnerObj);
  } catch (err) {
    alert("Login error: " + err.message);
  }
};

window.partnerLogout = () => {
  localStorage.removeItem("GoNeed_partner_session");
  location.reload();
};

window.switchPartnerTab = (tabName, fromPop = false) => {
  const ordersView = document.getElementById("tabOrdersView");
  const menuView = document.getElementById("tabMenuView");
  const navOrders = document.getElementById("pNavOrders");
  const navMenu = document.getElementById("pNavMenu");

  if (tabName === "menu") {
    ordersView.classList.add("hidden");
    menuView.classList.remove("hidden");
    navMenu.classList.add("active");
    navOrders.classList.remove("active");
    if (!fromPop) window.history.pushState({ pTab: "menu" }, "");
  } else {
    menuView.classList.add("hidden");
    ordersView.classList.remove("hidden");
    navOrders.classList.add("active");
    navMenu.classList.remove("active");
  }
};

function initPartnerDashboard(partnerObj) {
  currentPartner = partnerObj;
  currentShopDocId = partnerObj.shopId;

  document.getElementById("partnerAuthScreen").classList.add("hidden");
  document.getElementById("partnerDashboard").classList.remove("hidden");
  document.getElementById("dashOwnerPhone").innerText = partnerObj.ownerName + " • " + partnerObj.phone;

  onSnapshot(doc(db, "shops", currentShopDocId), (docSnap) => {
    if (!docSnap.exists()) return;
    currentShopData = { id: docSnap.id, ...docSnap.data() };

    document.getElementById("dashShopName").innerText = currentShopData.name || partnerObj.shopName;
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
    sub.innerText = "Accepting live orders";
  } else {
    label.innerText = "Shop is CLOSED";
    label.style.color = "#dc2626";
    sub.innerText = "Shop is offline for customers";
  }
}

window.toggleShopStatus = async () => {
  if (!currentShopDocId) return;
  const sw = document.getElementById("shopOpenSwitch");
  const nextState = sw ? sw.checked : true;
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { isOpen: nextState });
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
    const cleanShopName = (shopName || "").trim().toLowerCase();
    const myShopId = String(currentShopDocId || "");

    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const items = data.items || [];
      const orderMatchesId = myShopId && String(data.shopId || "") === myShopId;

      const matchingItems = items.filter(i => {
        const itemIdMatch = myShopId && String(i.shopId || "") === myShopId;
        const itemNameMatch = cleanShopName && (i.shopName || "").trim().toLowerCase() === cleanShopName;
        return itemIdMatch || itemNameMatch || orderMatchesId;
      });

      if (matchingItems.length > 0 && data.status !== "Cancelled") {
        const shopSubTotal = matchingItems.reduce((sum, i) => sum + ((Number(i.price) || 0) * (Number(i.qty) || 1)), 0);
        shopOrders.push({
          id: docSnap.id,
          ...data,
          matchingItems,
          shopSubTotal
        });
      }
    });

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
            <strong style="color:#083b27; font-size:15px;">Total: ₹${o.shopSubTotal}</strong>
            ${o.status === "Pending"
              ? `<button onclick="acceptShopOrder('${o.id}')" class="btn btn-green" style="padding:7px 14px; font-size:12px;">Accept Order</button>`
              : ((o.status === "Preparing" || o.status === "Accepted") && !o.shopReady
                ? `<button onclick="markOrderReady('${o.id}')" class="btn btn-amber" style="padding:7px 14px; font-size:12px;">Mark Ready</button>`
                : (o.shopReady ? `<span style="font-size:12px; color:#059669; font-weight:700;">✓ Ready for Pickup</span>` : ""))}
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

function renderPartnerMenu(menuList) {
  const container = document.getElementById("partnerMenuList");
  if (!container) return;

  if (menuList.length === 0) {
    container.innerHTML = "<p style='color:#64748b; font-size:13px;'>No items in your menu yet. Add one above!</p>";
    return;
  }

  container.innerHTML = menuList.map((item, idx) => {
    const inStock = item.inStock !== false;
    return `
      <div class="item-row">
        <div style="flex:1; padding-right:8px;">
          <div style="font-weight:700; font-size:14px;">${item.name}</div>
          <div style="font-size:13px; color:#059669; font-weight:700; margin-top:2px;">₹${item.price}</div>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button onclick="toggleItemStock(${idx})" class="pill-stock ${inStock ? 'pill-in' : 'pill-out'}">
            ${inStock ? 'In Stock' : 'Out of Stock'}
          </button>
          <button onclick="editItemPrice(${idx})" style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:8px; padding:5px 8px; font-size:11px; font-weight:700; cursor:pointer;">Edit ₹</button>
          <button onclick="deleteShopMenuItem(${idx})" style="background:#fee2e2; color:#dc2626; border:none; border-radius:8px; padding:5px 8px; font-size:12px; font-weight:700; cursor:pointer;">✕</button>
        </div>
      </div>
    `;
  }).join("");
}

window.addShopMenuItem = async () => {
  if (!currentShopDocId || !currentShopData) return;
  const name = document.getElementById("newItemName").value.trim();
  const price = Number(document.getElementById("newItemPrice").value);

  if (!name || !price || price <= 0) {
    alert("Please enter valid item name and price.");
    return;
  }

  const updatedMenu = [...(currentShopData.menu || [])];
  updatedMenu.push({
    id: "item_" + Date.now(),
    name,
    price,
    inStock: true
  });

  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { menu: updatedMenu });
    document.getElementById("newItemName").value = "";
    document.getElementById("newItemPrice").value = "";
    alert("Item added!");
  } catch (err) {
    alert("Error: " + err.message);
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
    alert("Error: " + err.message);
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
    alert("Error: " + err.message);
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
    alert("Error: " + err.message);
  }
};

window.addEventListener("DOMContentLoaded", () => {
  const saved = JSON.parse(localStorage.getItem("GoNeed_partner_session") || "null");
  if (saved && saved.id && saved.shopId) {
    initPartnerDashboard(saved);
  }
});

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
        reg.showNotification(title, { body: bodyText, icon: "/partner.png", vibrate: [300, 100, 300] });
      }
    } catch (e) {}
  }

  const seenOrderIds = new Set();
  let initialScanDone = false;

  onSnapshot(collection(db, "orders"), (snap) => {
    const saved = JSON.parse(localStorage.getItem("GoNeed_partner_session") || "null");
    if (!saved || !saved.shopId) return;
    const myShopName = ((currentShopData && currentShopData.name) || saved.shopName || "").trim().toLowerCase();
    const myShopId = String(saved.shopId || "");

    snap.forEach((docSnap) => {
      const id = docSnap.id;
      const o = docSnap.data();
      const items = o.items || [];
      const orderMatchesId = myShopId && String(o.shopId || "") === myShopId;

      const myItems = items.filter(i => {
        const itemIdMatch = myShopId && String(i.shopId || "") === myShopId;
        const itemNameMatch = myShopName && (i.shopName || "").trim().toLowerCase() === myShopName;
        return itemIdMatch || itemNameMatch || orderMatchesId;
      });
      if (myItems.length === 0) return;

      if (!initialScanDone) {
        seenOrderIds.add(id);
        return;
      }

      if (!seenOrderIds.has(id) && o.status !== "Cancelled") {
        seenOrderIds.add(id);
        const shopTotal = myItems.reduce((s, i) => s + ((Number(i.price) || 0) * (Number(i.qty) || 1)), 0);
        notifyPartner("New Order Received!", `Order #${id.slice(0, 6).toUpperCase()} • ₹${shopTotal} — Tap to accept.`);
      }
    });
    initialScanDone = true;
  });
})();
