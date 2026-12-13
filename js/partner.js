import {
  db, collection, addDoc, onSnapshot, doc, updateDoc,
  getDocs, query, where
} from "./firebase-config.js";

let currentPartner = null;
let currentShopDocId = null;
let currentShopData = null;

// Instant Auto-Login on App Open
const savedPartner = JSON.parse(localStorage.getItem("GoNeed_partner_session") || "null");
if (savedPartner && savedPartner.id && savedPartner.shopId) {
  initPartnerDashboard(savedPartner);
} else {
  document.getElementById("partnerAuthScreen").classList.remove("hidden");
}

window.togglePartnerAuth = (mode) => {
  document.getElementById("partnerLoginBox").classList.toggle("hidden", mode === "signup");
  document.getElementById("partnerSignupBox").classList.toggle("hidden", mode !== "signup");
};

window.partnerSignup = async () => {
  const ownerName = document.getElementById("pRegOwner").value.trim();
  const shopName = document.getElementById("pRegShopName").value.trim();
  const phone = document.getElementById("pRegPhone").value.replace(/\D/g, "");
  const password = document.getElementById("pRegPass").value.trim();

  if (!ownerName || !shopName || phone.length !== 10 || !password) {
    alert("Please fill Owner Name, Restaurant Name, 10-digit Mobile Number, and Password.");
    return;
  }

  const btn = document.getElementById("regSubmitBtn");
  btn.disabled = true;
  btn.innerText = "Creating Account...";

  try {
    await addDoc(collection(db, "partners"), {
      ownerName,
      shopName,
      phone,
      password,
      category: "Food",
      approved: false,
      shopId: "",
      createdAt: Date.now()
    });

    alert("Restaurant Account Created! Ask GoNeed Admin to approve & link your restaurant, then login.");
    togglePartnerAuth("login");
  } catch (err) {
    alert("Error: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "Create Restaurant Account";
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
      alert("Your restaurant account is waiting for Admin approval & shop linking.");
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

window.switchPartnerTab = (tabName) => {
  document.getElementById("tabOrdersView").classList.toggle("hidden", tabName !== "orders");
  document.getElementById("tabMenuView").classList.toggle("hidden", tabName !== "menu");
  document.getElementById("pNavOrders").classList.toggle("active", tabName === "orders");
  document.getElementById("pNavMenu").classList.toggle("active", tabName === "menu");
};

function updateShopStatusUI(isOpen) {
  const btn = document.getElementById("shopStatusBtn");
  const txt = document.getElementById("shopStatusText");
  if (!btn || !txt) return;

  if (isOpen) {
    btn.classList.remove("closed");
    txt.innerText = "Shop OPEN";
  } else {
    btn.classList.add("closed");
    txt.innerText = "Shop CLOSED";
  }
}

window.toggleShopStatus = async () => {
  if (!currentShopDocId || !currentShopData) return;
  const currentlyOpen = currentShopData.isOpen !== false;
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { isOpen: !currentlyOpen });
  } catch (err) {
    alert("Error updating status: " + err.message);
  }
};

function playRestaurantBell() {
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

let allMyShopOrders = [];

function getPartnerTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getPartnerOrderDateStr(ts) {
  if (!ts) return "";
  const dt = new Date(ts);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

window.onPartnerDateChange = () => {
  renderPartnerOrdersByDate();
};

function initPartnerDashboard(partnerObj) {
  currentPartner = partnerObj;
  currentShopDocId = String(partnerObj.shopId || "");

  document.getElementById("partnerAuthScreen").classList.add("hidden");
  document.getElementById("partnerDashboard").classList.remove("hidden");
  document.getElementById("dashOwnerPhone").innerText = partnerObj.ownerName + " • +91 " + partnerObj.phone;

  const dateInp = document.getElementById("partnerHistoryDate");
  if (dateInp && !dateInp.value) {
    dateInp.value = getPartnerTodayStr();
  }

  onSnapshot(doc(db, "shops", currentShopDocId), (docSnap) => {
    if (!docSnap.exists()) return;
    currentShopData = { id: docSnap.id, ...docSnap.data() };

    document.getElementById("dashShopName").innerText = currentShopData.name || partnerObj.shopName;
    updateShopStatusUI(currentShopData.isOpen !== false);
    renderPartnerMenu(currentShopData.menu || []);
    startOrderListener(currentShopData.name || partnerObj.shopName);
  });
}

let ordersListenerStarted = false;
function startOrderListener(shopName) {
  if (ordersListenerStarted) return;
  ordersListenerStarted = true;

  const seenOrderIds = new Set();
  let firstLoad = true;

  onSnapshot(collection(db, "orders"), (snap) => {
    let collectedOrders = [];
    const cleanName = (shopName || "").trim().toLowerCase();

    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const items = data.items || [];
      const orderIdMatch = currentShopDocId && String(data.shopId || "") === currentShopDocId;

      const myItems = items.filter(i => {
        const itemIdMatch = currentShopDocId && String(i.shopId || "") === currentShopDocId;
        const itemNameMatch = cleanName && (i.shopName || "").trim().toLowerCase() === cleanName;
        return orderIdMatch || itemIdMatch || itemNameMatch;
      });

      if (myItems.length === 0 || data.status === "Cancelled") return;

      if (firstLoad) {
        seenOrderIds.add(docSnap.id);
      } else if (!seenOrderIds.has(docSnap.id) && data.status === "Pending") {
        seenOrderIds.add(docSnap.id);
        playRestaurantBell();
      }

      const shopTotal = myItems.reduce((sum, i) => sum + ((Number(i.price) || 0) * (Number(i.qty) || 1)), 0);

      collectedOrders.push({
        id: docSnap.id,
        ...data,
        myItems,
        shopTotal
      });
    });

    firstLoad = false;
    collectedOrders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    allMyShopOrders = collectedOrders;

    const todayStr = getPartnerTodayStr();
    const liveActiveCount = allMyShopOrders.filter(o =>
      getPartnerOrderDateStr(o.timestamp) === todayStr && o.status !== "Delivered" && !o.shopReady
    ).length;
    document.getElementById("navOrdersLabel").innerText = liveActiveCount > 0 ? `Live Orders (${liveActiveCount})` : "Live Orders";

    renderPartnerOrdersByDate();
  });
}

function renderPartnerOrdersByDate() {
  const ordersListEl = document.getElementById("partnerOrdersList");
  const dateInp = document.getElementById("partnerHistoryDate");
  const selectedDate = (dateInp && dateInp.value) ? dateInp.value : getPartnerTodayStr();

  const filteredOrders = allMyShopOrders.filter(o => getPartnerOrderDateStr(o.timestamp) === selectedDate);
  const totalRevenue = filteredOrders.reduce((sum, o) => sum + (Number(o.shopTotal) || 0), 0);

  document.getElementById("todayOrdCount").innerText = filteredOrders.length;
  document.getElementById("todayOrdRev").innerText = "₹" + totalRevenue;

  if (filteredOrders.length === 0) {
    ordersListEl.innerHTML = `<div class="card" style="text-align:center; color:#64748b; padding:28px 16px;">No orders found for ${selectedDate}.</div>`;
    return;
  }

  ordersListEl.innerHTML = filteredOrders.map(o => {
    const dishesHtml = o.myItems.map(i => `<div>${i.qty}× ${i.name} <span style="color:#64748b; font-weight:500;">(₹${i.price * i.qty})</span></div>`).join("");
    const timeStr = o.timestamp ? new Date(o.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

    let statusBadge = `<span class="badge b-new">NEW ORDER</span>`;
    if (o.status === "Delivered") statusBadge = `<span class="badge b-ready">DELIVERED</span>`;
    else if (o.shopReady) statusBadge = `<span class="badge b-ready">READY FOR PICKUP</span>`;
    else if (o.status === "Preparing" || o.status === "Accepted") statusBadge = `<span class="badge b-prep">PREPARING</span>`;

    let actionBtn = "";
    if (o.status === "Pending") {
      actionBtn = `<button onclick="acceptShopOrder('${o.id}')" class="btn btn-green">Accept Order →</button>`;
    } else if (!o.shopReady && o.status !== "Delivered") {
      actionBtn = `<button onclick="markOrderReady('${o.id}')" class="btn btn-amber">📦 Mark Ready</button>`;
    } else if (o.shopReady && o.status !== "Delivered") {
      actionBtn = `<div style="text-align:center; font-size:13px; font-weight:700; color:#059669; padding:8px; background:#f0fdf4; border-radius:10px;">✓ Ready • Waiting for GoNeed Rider</div>`;
    }

    return `
      <div class="card">
        <div class="order-top">
          <div>
            <div class="ord-id">Order #${o.id.slice(0, 6).toUpperCase()}</div>
            <div class="ord-cust">👤 ${o.customerName || "Customer"} • ${timeStr}</div>
          </div>
          ${statusBadge}
        </div>
        <div class="dish-list">${dishesHtml}</div>
        <div class="ord-total-row">
          <span>Total: ₹${o.shopTotal}</span>
          <span style="font-size:12px; color:#64748b; font-weight:600;">${o.myItems.length} item(s)</span>
        </div>
        ${actionBtn}
      </div>
    `;
  }).join("");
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
    container.innerHTML = "<p style='color:#64748b; font-size:13px; padding:10px 0;'>No dishes added yet. Add your first dish above!</p>";
    return;
  }

  container.innerHTML = menuList.map((item, idx) => {
    const inStock = item.inStock !== false;
    return `
      <div class="item-row">
        <div style="flex:1; padding-right:8px;">
          <div style="font-weight:700; font-size:15px; color:#0f172a;">${item.name}</div>
          <div style="font-size:13px; color:#059669; font-weight:800; margin-top:2px;">₹${item.price}</div>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button onclick="toggleItemStock(${idx})" class="stock-pill ${inStock ? 'in-stk' : 'out-stk'}">
            ${inStock ? 'In Stock' : 'Out of Stock'}
          </button>
          <button onclick="editItemPrice(${idx})" class="icon-btn" style="background:#f1f5f9; color:#334155;">Edit ₹</button>
          <button onclick="deleteShopMenuItem(${idx})" class="icon-btn" style="background:#fee2e2; color:#dc2626;">✕</button>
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
    alert("Please enter valid dish name and price.");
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
  } catch (err) {
    alert("Error: " + err.message);
  }
};

window.editItemPrice = async (index) => {
  if (!currentShopDocId || !currentShopData) return;
  const updatedMenu = [...(currentShopData.menu || [])];
  const item = updatedMenu[index];
  if (!item) return;

  const newPriceStr = prompt("Enter new price (₹) for " + item.name + ":", item.price);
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

  updatedMenu[index] = { ...item, inStock: item.inStock === false };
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

  if (!confirm("Delete '" + item.name + "' from menu?")) return;
  updatedMenu.splice(index, 1);
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { menu: updatedMenu });
  } catch (err) {
    alert("Error: " + err.message);
  }
};


/* Mobile Back Button Step-by-Step Navigation */
(function initPartnerBackNav() {
  let onSubScreen = false;

  const origSwitch = window.switchPartnerTab;
  window.switchPartnerTab = (tabName, fromBack = false) => {
    origSwitch(tabName);
    if (tabName === "menu" && !fromBack && !onSubScreen) {
      onSubScreen = true;
      window.history.pushState({ pStep: "menu" }, "");
    } else if (tabName === "orders" && !fromBack && onSubScreen) {
      onSubScreen = false;
    }
  };

  const origToggleAuth = window.togglePartnerAuth;
  window.togglePartnerAuth = (mode, fromBack = false) => {
    origToggleAuth(mode);
    if (mode === "signup" && !fromBack && !onSubScreen) {
      onSubScreen = true;
      window.history.pushState({ pStep: "signup" }, "");
    } else if (mode === "login" && !fromBack && onSubScreen) {
      onSubScreen = false;
    }
  };

  window.addEventListener("popstate", () => {
    if (!onSubScreen) return;
    onSubScreen = false;

    const menuView = document.getElementById("tabMenuView");
    if (menuView && !menuView.classList.contains("hidden")) {
      window.switchPartnerTab("orders", true);
    }

    const signupBox = document.getElementById("partnerSignupBox");
    if (signupBox && !signupBox.classList.contains("hidden")) {
      window.togglePartnerAuth("login", true);
    }
  });
})();

