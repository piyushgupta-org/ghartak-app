import { db, collection, addDoc, onSnapshot, doc, updateDoc, getDocs, query, where } from "./firebase-config.js";

let currentPartner = null;
let currentShopDocId = null;
let currentShopData = null;

// Mobile Back Button Support for Tabs
window.addEventListener("popstate", () => {
  const menuTab = document.getElementById("tabMenuView");
  const profTab = document.getElementById("tabProfileView");
  if ((menuTab && !menuTab.classList.contains("hidden")) || (profTab && !profTab.classList.contains("hidden"))) {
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

window.partnerSignup = async () => {
  const ownerName = document.getElementById("pRegOwner").value.trim();
  const shopName = document.getElementById("pRegShopName").value.trim();
  const category = document.getElementById("pRegCategory").value;
  const phone = document.getElementById("pRegPhone").value.trim();
  const password = document.getElementById("pRegPass").value.trim();

  if (!ownerName || !shopName || phone.length !== 10 || !password) {
    alert("Please fill all details and enter a valid 10-digit mobile number.");
    return;
  }

  try {
    const q = query(collection(db, "partners"), where("phone", "==", phone));
    const existing = await getDocs(q);
    if (!existing.empty) {
      alert("This mobile number is already registered. Please login.");
      return;
    }

    await addDoc(collection(db, "partners"), {
      ownerName,
      shopName,
      category,
      phone,
      password,
      approved: false,
      shopId: "",
      createdAt: Date.now()
    });

    alert("Registration submitted! Please contact GoNeed Admin to approve and link your shop.");
    togglePartnerAuth("login");
  } catch (err) {
    alert("Error: " + err.message);
  }
};

window.partnerLogin = async () => {
  const phone = document.getElementById("pLoginPhone").value.trim();
  const password = document.getElementById("pLoginPass").value.trim();

  if (!phone || !password) {
    alert("Please enter mobile number and password.");
    return;
  }

  try {
    const q = query(collection(db, "partners"), where("phone", "==", phone), where("password", "==", password));
    const snap = await getDocs(q);

    if (snap.empty) {
      alert("Invalid mobile number or password.");
      return;
    }

    let partnerObj = null;
    snap.forEach(d => { partnerObj = { id: d.id, ...d.data() }; });

    if (!partnerObj.approved || !partnerObj.shopId) {
      alert("Your partner account is pending Admin approval or shop linking.");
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
  const profileView = document.getElementById("tabProfileView");

  const navOrders = document.getElementById("pNavOrders");
  const navMenu = document.getElementById("pNavMenu");
  const navProfile = document.getElementById("pNavProfile");

  [ordersView, menuView, profileView].forEach(el => el.classList.add("hidden"));
  [navOrders, navMenu, navProfile].forEach(el => el.classList.remove("active"));

  if (tabName === "menu") {
    menuView.classList.remove("hidden");
    navMenu.classList.add("active");
    if (!fromPop) window.history.pushState({ pTab: "menu" }, "");
  } else if (tabName === "profile") {
    profileView.classList.remove("hidden");
    navProfile.classList.add("active");
    if (!fromPop) window.history.pushState({ pTab: "profile" }, "");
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
  document.getElementById("dashOwnerPhone").innerText = partnerObj.ownerName + " • " + partnerObj.phone;

  // Listen to linked shop data in real time
  onSnapshot(doc(db, "shops", currentShopDocId), (docSnap) => {
    if (!docSnap.exists()) return;
    currentShopData = { id: docSnap.id, ...docSnap.data() };

    document.getElementById("dashShopName").innerText = currentShopData.name || partnerObj.shopName;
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
  const banner = document.getElementById("shopStatusBanner");
  const label = document.getElementById("shopStatusLabel");
  const btn = document.getElementById("toggleShopOpenBtn");

  if (isOpen) {
    banner.className = "status-banner status-open";
    label.innerText = "Shop is OPEN";
    btn.className = "btn btn-red";
    btn.innerText = "Close Shop";
  } else {
    banner.className = "status-banner status-closed";
    label.innerText = "Shop is CLOSED";
    btn.className = "btn btn-green";
    btn.innerText = "Open Shop";
  }
}

window.toggleShopStatus = async () => {
  if (!currentShopDocId || !currentShopData) return;
  const currentlyOpen = currentShopData.isOpen !== false;
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), {
      isOpen: !currentlyOpen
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

    if (shopOrders.length === 0) {
      ordersListEl.innerHTML = "<div class='card' style='text-align:center; color:#64748b;'>No orders for your shop yet.</div>";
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
            <span class="badge ${o.status === 'Delivered' ? 'badge-in' : 'badge-out'}">${o.status}</span>
          </div>
          <div style="font-size:12px; color:#64748b; margin-bottom:8px;">Customer: ${o.customerName} • ${timeText}</div>
          <div style="font-size:13px; background:#f8fafc; padding:8px 10px; border-radius:8px; margin-bottom:8px;">
            ${itemsHtml}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color:#083b27; font-size:15px;">Your Total: ₹${o.shopSubTotal}</strong>
            ${o.status === "Pending" || o.status === "Accepted" ? `<button onclick="markOrderReady('${o.id}')" class="btn btn-amber" style="padding:6px 12px; font-size:12px;">Mark Food Ready</button>` : ""}
          </div>
        </div>
      `;
    }).join("");
  });
}

window.markOrderReady = async (orderId) => {
  try {
    await updateDoc(doc(db, "orders", orderId), {
      shopReady: true
    });
    alert("Order marked as Ready for Rider pickup!");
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
        <div style="flex:1;">
          <div style="font-weight:700; font-size:14px;">${item.name}</div>
          <div style="font-size:12px; color:#64748b; margin-top:2px;">
            Price: <strong>₹${item.price}</strong>
            <button onclick="editItemPrice(${idx})" style="margin-left:6px; padding:2px 7px; font-size:11px; border:1px solid #cbd5e1; border-radius:5px; background:#f8fafc; cursor:pointer;">Edit ₹</button>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button onclick="toggleItemStock(${idx})" class="btn ${inStock ? 'btn-green' : 'btn-red'}" style="padding:6px 10px; font-size:11px;">
            ${inStock ? 'In Stock' : 'Out of Stock'}
          </button>
          <button onclick="deleteShopMenuItem(${idx})" style="background:#fee2e2; color:#dc2626; border:none; border-radius:6px; padding:6px 8px; font-weight:700; cursor:pointer;">✕</button>
        </div>
      </div>
    `;
  }).join("");
}

window.addShopMenuItem = async () => {
  if (!currentShopDocId || !currentShopData) return;
  const name = document.getElementById("newItemName").value.trim();
  const price = Number(document.getElementById("newItemPrice").value);
  const desc = document.getElementById("newItemDesc").value.trim();

  if (!name || !price || price <= 0) {
    alert("Please enter valid item name and price.");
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
    alert("New item added to your menu!");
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
    alert("Please enter a valid amount.");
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
    alert("Error updating stock status: " + err.message);
  }
};

window.deleteShopMenuItem = async (index) => {
  if (!currentShopDocId || !currentShopData) return;
  const updatedMenu = [...(currentShopData.menu || [])];
  const item = updatedMenu[index];
  if (!item) return;

  if (!confirm(`Delete "${item.name}" from your menu?`)) return;
  updatedMenu.splice(index, 1);
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { menu: updatedMenu });
  } catch (err) {
    alert("Error deleting item: " + err.message);
  }
};

window.saveShopSettings = async () => {
  if (!currentShopDocId) return;
  const delTime = document.getElementById("editDeliveryTime").value.trim() || "20-25 mins";
  try {
    await updateDoc(doc(db, "shops", currentShopDocId), { deliveryTime: delTime });
    alert("Shop settings updated!");
  } catch (err) {
    alert("Error saving settings: " + err.message);
  }
};

// Auto-login if session exists
window.addEventListener("DOMContentLoaded", () => {
  const saved = JSON.parse(localStorage.getItem("GoNeed_partner_session") || "null");
  if (saved && saved.id && saved.shopId) {
    initPartnerDashboard(saved);
  }
});
