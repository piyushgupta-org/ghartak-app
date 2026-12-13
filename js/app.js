import { db, collection, addDoc, onSnapshot } from "./firebase-config.js";

/* Silent Mobile Back Button Navigation Manager */
window.GoNeedNav = (function () {
  let navStack = [];
  let isHandlingPopState = false;

  function push(stepName, closeFn) {
    if (isHandlingPopState) return;
    const existingIdx = navStack.findIndex(item => item.name === stepName);
    if (existingIdx !== -1) {
      navStack[existingIdx].close = closeFn;
      return;
    }
    navStack.push({ name: stepName, close: closeFn });
    window.history.pushState({ gnStep: stepName }, "");
  }

  function popUI(stepName) {
    if (isHandlingPopState) return;
    const idx = navStack.findIndex(item => item.name === stepName);
    if (idx !== -1) {
      navStack.splice(idx, 1);
      if (window.history.state && window.history.state.gnStep) {
        isHandlingPopState = true;
        window.history.back();
        setTimeout(() => { isHandlingPopState = false; }, 60);
      }
    }
  }

  function resetToHome() {
    navStack = [];
    if (window.history.state && window.history.state.gnStep) {
      isHandlingPopState = true;
      window.history.back();
      setTimeout(() => { isHandlingPopState = false; }, 60);
    }
  }

  window.addEventListener("popstate", () => {
    if (isHandlingPopState) return;
    if (navStack.length > 0) {
      isHandlingPopState = true;
      const lastStep = navStack.pop();
      if (typeof lastStep.close === "function") {
        lastStep.close();
      }
      setTimeout(() => { isHandlingPopState = false; }, 60);
    }
  });

  return { push, popUI, resetToHome };
})();

let cart = {};
let currentShop = null;
let allDirectGroceries = [];

const shopsView = document.getElementById("shops-view");
const menuView = document.getElementById("menu-view");
const shopsListEl = document.getElementById("shops-list");
const menuListEl = document.getElementById("menu-list");
const selectedShopHeader = document.getElementById("selected-shop-header");
const searchInput = document.getElementById("search-input");

const directGroceriesBox = document.getElementById("direct-groceries-box");
const directGroceriesList = document.getElementById("direct-groceries-list");
const groceryItemsCount = document.getElementById("grocery-items-count");

const floatingCart = document.getElementById("floating-cart");
const cartCountEl = document.getElementById("cart-count");
const cartTotalEl = document.getElementById("cart-total");

const checkoutModal = document.getElementById("checkout-modal");
const checkoutItemsEl = document.getElementById("checkout-items");
const subTotalEl = document.getElementById("sub-total");
const grandTotalEl = document.getElementById("grand-total");

function closeShopMenuUI() {
  menuView.classList.add("hidden");
  shopsView.classList.remove("hidden");
  currentShop = null;
}

function closeCheckoutModalUI() {
  checkoutModal.classList.add("hidden");
  const navHomeBtn = document.getElementById("nav-home-btn");
  if (navHomeBtn) {
    document.querySelectorAll(".gn-nav-item").forEach(i => i.classList.remove("active"));
    navHomeBtn.classList.add("active");
  }
}

function resetCategoryToAllUI() {
  const allPill = document.querySelector('.pill[data-cat="All"]');
  if (allPill) {
    document.querySelectorAll(".pill").forEach(b => b.classList.remove("active"));
    allPill.classList.add("active");
  }
  if (directGroceriesBox) directGroceriesBox.classList.add("hidden");
  const pharmacyBox = document.getElementById("direct-pharmacy-box");
  if (pharmacyBox) pharmacyBox.classList.add("hidden");
  if (shopsListEl) shopsListEl.classList.remove("hidden");
  const mainHeading = document.getElementById("main-list-heading");
  if (mainHeading) mainHeading.innerText = "Popular Shops Near You";
  renderShops(allShops);
}

function renderShops(shops) {
  shopsListEl.innerHTML = "";
  if (shops.length === 0) {
    shopsListEl.innerHTML = "<p style='text-align:center; color:#64748b; padding:20px;'>No shops or items found.</p>";
    return;
  }

  shops.forEach(shop => {
    const isOpen = shop.isOpen !== false;
    const card = document.createElement("div");
    card.className = "shop-card";
    if (!isOpen) {
      card.style.opacity = "0.65";
      card.style.filter = "grayscale(40%)";
    }
    card.innerHTML = `
      <div class="shop-img-wrapper">
        <img src="${shop.image}" alt="${shop.name}">
        <span class="delivery-pill" style="${!isOpen ? 'background:#dc2626; color:#fff;' : ''}">
          ${isOpen ? '⏱️ ' + shop.deliveryTime : '🔴 Currently Closed'}
        </span>
      </div>
      <div class="shop-info">
        <div class="shop-title-row">
          <h3 class="shop-name">${shop.name}</h3>
          <span class="rating-badge">★ ${shop.rating}</span>
        </div>
        <p class="shop-meta">${shop.category}${!isOpen ? ' • Closed Now' : ''}</p>
      </div>
    `;
    card.addEventListener("click", () => {
      if (!isOpen) {
        alert(`Sorry, ${shop.name} is currently closed. Please check back later!`);
        return;
      }
      openShopMenu(shop);
    });
    shopsListEl.appendChild(card);
  });
}
let activeGrocerySubCat = "All";

document.querySelectorAll(".g-sub-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".g-sub-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    activeGrocerySubCat = btn.getAttribute("data-subcat") || "All";
    renderDirectGroceries(searchInput ? searchInput.value.toLowerCase().trim() : "");
  });
});

function renderDirectGroceries(searchQuery = "") {
  let allGroceryItems = [...allDirectGroceries];

  if (activeGrocerySubCat && activeGrocerySubCat !== "All") {
    allGroceryItems = allGroceryItems.filter(i => (i.subCategory || "Atta & Dal") === activeGrocerySubCat);
  }

  if (searchQuery) {
    allGroceryItems = allGroceryItems.filter(i => i.name.toLowerCase().includes(searchQuery));
  }

  if (groceryItemsCount) groceryItemsCount.innerText = `${allGroceryItems.length} Items`;
  if (!directGroceriesList) return;
  directGroceriesList.innerHTML = "";

  if (allGroceryItems.length === 0) {
    directGroceriesList.innerHTML = "<p style='grid-column:1/-1; text-align:center; color:#64748b; padding:24px 10px;'>No items found in this category.</p>";
    return;
  }

  allGroceryItems.forEach(item => {
    const qty = cart[item.id] ? cart[item.id].qty : 0;
    const price = Number(item.price) || 0;
    const mrp = Number(item.mrp) || price;
    const hasDiscount = mrp > price;
    const discount = hasDiscount ? Math.round(((mrp - price) / mrp) * 100) : 0;
    const imgUrl = item.image || "icon.png";

    const card = document.createElement("div");
    card.className = "g-card";
    card.innerHTML = `
      ${hasDiscount && discount > 0 ? `<span class="g-badge">${discount}% OFF</span>` : ""}
      <div class="g-img-box">
        <img src="${imgUrl}" alt="${item.name}">
      </div>
      <h4 class="g-title">${item.name}</h4>
      <span class="g-weight">${item.weight || "1 Pack"}</span>
      <div class="g-footer">
        <div class="g-price-box">
          <span class="g-price">₹${price}</span>
          ${hasDiscount ? `<span class="g-mrp">₹${mrp}</span>` : ""}
        </div>
        <div id="g-btn-${item.id}"></div>
      </div>
    `;
    directGroceriesList.appendChild(card);
    renderGroceryButton(item, qty);
  });
}

function renderGroceryButton(item, qty) {
  const container = document.getElementById(`g-btn-${item.id}`);
  if (!container) return;
  container.innerHTML = "";

  if (qty === 0) {
    const addBtn = document.createElement("button");
    addBtn.className = "add-btn";
    addBtn.innerText = "ADD +";
    addBtn.onclick = () => updateGroceryCart(item, 1);
    container.appendChild(addBtn);
  } else {
    const controls = document.createElement("div");
    controls.className = "qty-controls";
    controls.innerHTML = `<button>-</button><span>${qty}</span><button>+</button>`;
    const [minusBtn, , plusBtn] = controls.children;
    minusBtn.onclick = () => updateGroceryCart(item, -1);
    plusBtn.onclick = () => updateGroceryCart(item, 1);
    container.appendChild(controls);
  }
}

function updateGroceryCart(item, change) {
  if (!cart[item.id]) {
    cart[item.id] = { ...item, qty: 0, shopName: item.shopName || "GoNeed Daily Mart" };
  }
  cart[item.id].qty += change;
  if (cart[item.id].qty <= 0) delete cart[item.id];

  const newQty = cart[item.id] ? cart[item.id].qty : 0;
  renderGroceryButton(item, newQty);
  updateFloatingCart();
}

document.querySelectorAll(".pill").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pill").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");

    const category = (btn.getAttribute("data-cat") || "").toLowerCase();
    if (category.includes("grocer")) {
      shopsListEl.classList.add("hidden");
      if (directGroceriesBox) directGroceriesBox.classList.remove("hidden");
      renderDirectGroceries(searchInput.value.toLowerCase().trim());
      window.GoNeedNav.push("category", resetCategoryToAllUI);
    } else if (category === "all") {
      if (directGroceriesBox) directGroceriesBox.classList.add("hidden");
      shopsListEl.classList.remove("hidden");
      renderShops(allShops);
      window.GoNeedNav.popUI("category");
    } else {
      if (directGroceriesBox) directGroceriesBox.classList.add("hidden");
      shopsListEl.classList.remove("hidden");
      const rawCat = btn.getAttribute("data-cat");
      const filtered = allShops.filter(shop => shop.category === rawCat);
      renderShops(filtered);
      window.GoNeedNav.push("category", resetCategoryToAllUI);
    }
  });
});

function openShopMenu(shop) {
  currentShop = shop;
  shopsView.classList.add("hidden");
  menuView.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });

  selectedShopHeader.innerHTML = `
    <h2>${shop.name}</h2>
    <p class="shop-meta">${shop.category} • Delivery in ${shop.deliveryTime}</p>
  `;
  renderMenuItems(shop.menu);
  window.GoNeedNav.push("shop-menu", closeShopMenuUI);
}

function renderMenuItems(menu) {
  menuListEl.innerHTML = "";
  const sectionTitle = document.querySelector("#menu-view .section-title");
  if (sectionTitle) {
    sectionTitle.innerText = `Menu Items (${menu.length})`;
  }

  menu.forEach(item => {
    const qty = cart[item.id] ? cart[item.id].qty : 0;
    const itemDiv = document.createElement("div");
    itemDiv.className = "z-dish-card";
    const hasPhoto = item.image && item.image.trim() !== "";
    const tagHTML = item.tag ? `<span class="z-dish-tag">★ ${item.tag}</span>` : "";
    const descHTML = item.desc ? `<p class="z-dish-desc">${item.desc}</p>` : "";

    itemDiv.innerHTML = `
      ${hasPhoto ? `
        <div class="z-dish-media">
          <img src="${item.image}" alt="${item.name}">
          <span class="z-veg-pill"><span class="z-veg-dot"></span> Veg</span>
          ${tagHTML}
        </div>
      ` : ""}
      <div class="z-dish-body">
        <div class="z-dish-top">
          <div class="z-dish-title-wrap">
            ${!hasPhoto ? `<span class="z-veg-inline"><span class="z-veg-dot"></span></span>` : ""}
            <h4 class="z-dish-name">${item.name}</h4>
          </div>
          <span class="z-dish-price">₹${item.price}</span>
        </div>
        <div class="z-dish-bottom">
          <div class="z-dish-desc-box">
            ${descHTML || `<p class="z-dish-desc">Freshly prepared on order</p>`}
          </div>
          <div id="btn-container-${item.id}"></div>
        </div>
      </div>
    `;
    menuListEl.appendChild(itemDiv);
    renderButtonControls(item, qty);
  });
}

function renderButtonControls(item, qty) {
  const container = document.getElementById(`btn-container-${item.id}`);
  if (!container) return;
  container.innerHTML = "";

  if (item.inStock === false) {
    const outBadge = document.createElement("span");
    outBadge.innerText = "Out of Stock";
    Object.assign(outBadge.style, {
      display: "inline-block",
      padding: "6px 10px",
      background: "#fee2e2",
      color: "#b91c1c",
      borderRadius: "8px",
      fontSize: "12px",
      fontWeight: "700"
    });
    container.appendChild(outBadge);
    return;
  }

  if (qty === 0) {
    const addBtn = document.createElement("button");
    addBtn.className = "add-btn";
    addBtn.innerText = "+ ADD";
    addBtn.addEventListener("click", () => updateCart(item.id, 1));
    container.appendChild(addBtn);
  } else {
    const controls = document.createElement("div");
    controls.className = "qty-controls";

    const minusBtn = document.createElement("button");
    minusBtn.innerText = "-";
    minusBtn.addEventListener("click", () => updateCart(item.id, -1));

    const qtySpan = document.createElement("span");
    qtySpan.innerText = qty;

    const plusBtn = document.createElement("button");
    plusBtn.innerText = "+";
    plusBtn.addEventListener("click", () => updateCart(item.id, 1));

    controls.append(minusBtn, qtySpan, plusBtn);
    container.appendChild(controls);
  }
}

function updateCart(itemId, change) {
  const item = currentShop.menu.find(m => m.id === itemId);
  if (!item) return;

  if (item.inStock === false && change > 0) {
    alert("Sorry, this item is currently out of stock.");
    return;
  }

  if (!cart[itemId]) {
    cart[itemId] = {
      ...item,
      qty: 0,
      shopId: String(currentShop.id || ""),
      shopName: currentShop.name || "",
      category: currentShop.category || "Food"
    };
  }

  cart[itemId].qty += change;
  if (cart[itemId].qty <= 0) delete cart[itemId];

  const newQty = cart[itemId] ? cart[itemId].qty : 0;
  renderButtonControls(item, newQty);
  updateFloatingCart();
}

function updateFloatingCart() {
  const items = Object.values(cart);
  const totalQty = items.reduce((sum, item) => sum + item.qty, 0);
  const totalPrice = items.reduce((sum, item) => sum + (item.price * item.qty), 0);

  if (totalQty > 0) {
    floatingCart.classList.remove("hidden");
    cartCountEl.innerText = `${totalQty} ${totalQty === 1 ? 'Item' : 'Items'}`;
    cartTotalEl.innerText = `₹${totalPrice}`;
  } else {
    floatingCart.classList.add("hidden");
  }
}

document.getElementById("back-to-shops").addEventListener("click", () => {
  closeShopMenuUI();
  window.GoNeedNav.popUI("shop-menu");
});

searchInput.addEventListener("input", (e) => {
  const query = e.target.value.toLowerCase().trim();
  const activeCat = (document.querySelector(".pill.active")?.getAttribute("data-cat") || "").toLowerCase();

  if (activeCat.includes("grocer")) {
    renderDirectGroceries(query);
  } else {
    const filtered = allShops.filter(shop => 
      shop.name.toLowerCase().includes(query) || 
      shop.menu.some(m => m.name.toLowerCase().includes(query))
    );
    renderShops(filtered);
  }
});

function calculateBill(subTotal) {
  const deliveryCharge = subTotal >= 199 ? 0 : 15;
  const isUpi = document.getElementById("payment-method")?.value === "UPI Online";
  const onlineDiscount = isUpi ? 5 : 0;
  const finalTotal = Math.max(0, subTotal + deliveryCharge - onlineDiscount);
  return { deliveryCharge, onlineDiscount, finalTotal };
}

function renderCheckoutModal() {
  const items = Object.values(cart);
  if (items.length === 0) {
    closeCheckoutModalUI();
    window.GoNeedNav.popUI("checkout");
    return;
  }

  checkoutItemsEl.innerHTML = "";
  let subTotal = 0;

  items.forEach(item => {
    const itemTotal = item.price * item.qty;
    subTotal += itemTotal;
    checkoutItemsEl.innerHTML += `
      <div class="checkout-item-row" style="align-items:center; border-bottom:1px solid #f1f5f9; padding:8px 0;">
        <div style="flex:1;">
          <strong style="font-size:14px;">${item.name}</strong>
          <span style="display:block; font-size:11px; color:#0284c7; font-weight:600;">🏪 ${item.shopName || "Local Shop"}</span>
          <span style="display:block; font-size:12px; color:#64748b;">₹${item.price} x ${item.qty} = ₹${itemTotal}</span>
        </div>
        <div class="qty-controls" style="transform:scale(0.85);">
          <button type="button" onclick="changeCartFromModal('${item.id}', -1)">-</button>
          <span>${item.qty}</span>
          <button type="button" onclick="changeCartFromModal('${item.id}', 1)">+</button>
        </div>
      </div>
    `;
  });

  const { deliveryCharge, onlineDiscount, finalTotal } = calculateBill(subTotal);

  subTotalEl.innerHTML = `
    <div style="font-size:13px; color:#475569; line-height:1.8;">
      <div style="display:flex; justify-content:space-between;"><span>Item Total:</span> <span>₹${subTotal}</span></div>
      <div style="display:flex; justify-content:space-between;"><span>Delivery Fee ${subTotal >= 199 ? "(Free above ₹199)" : ""}:</span> <span style="color:${deliveryCharge === 0 ? '#10b981' : '#334155'};">${deliveryCharge === 0 ? "FREE" : "₹" + deliveryCharge}</span></div>
      ${onlineDiscount > 0 ? `<div style="display:flex; justify-content:space-between; color:#10b981; font-weight:bold;"><span>Online UPI Discount:</span> <span>-₹${onlineDiscount}</span></div>` : `<div style="font-size:11px; color:#0284c7;">💡 Select UPI Online to get flat ₹5 OFF!</div>`}
    </div>
  `;
  grandTotalEl.innerText = `₹${finalTotal}`;
  checkoutModal.classList.remove("hidden");
  window.GoNeedNav.push("checkout", closeCheckoutModalUI);
}

window.changeCartFromModal = (itemId, change) => {
  if (!cart[itemId]) return;
  const itemObj = { ...cart[itemId] };
  cart[itemId].qty += change;
  if (cart[itemId].qty <= 0) delete cart[itemId];

  updateFloatingCart();
  if (currentShop) renderMenuItems(currentShop.menu);
  renderGroceryButton(itemObj, cart[itemId] ? cart[itemId].qty : 0);
  renderCheckoutModal();
};

document.getElementById("open-checkout-btn").addEventListener("click", renderCheckoutModal);
document.getElementById("close-checkout").addEventListener("click", () => {
  closeCheckoutModalUI();
  window.GoNeedNav.popUI("checkout");
});

document.getElementById("order-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const items = Object.values(cart);
  if (items.length === 0) {
    alert("Your cart is empty!");
    return;
  }

  const submitBtn = document.getElementById("submit-order-btn");
  submitBtn.disabled = true;
  submitBtn.innerText = "Placing Order...";

  const subTotal = items.reduce((sum, item) => sum + ((Number(item.price) || 0) * (Number(item.qty) || 1)), 0);
  const { deliveryCharge, onlineDiscount, finalTotal } = calculateBill(subTotal);
  const paySelect = document.getElementById("payment-method");

  const activeShopId = currentShop ? String(currentShop.id) : String(items[0]?.shopId || "goneed_mart");
  const activeShopName = currentShop ? currentShop.name : (items[0]?.shopName || "GoNeed Mart");
  const isFoodOrder = Boolean(currentShop) || Boolean(items[0]?.shopId) || (items[0]?.category || "").toLowerCase().includes("food");

  const orderData = {
    shopId: activeShopId,
    shopName: activeShopName,
    orderType: isFoodOrder ? "food" : "direct",
    customerName: document.getElementById("cust-name").value.trim(),
    customerPhone: document.getElementById("cust-phone").value.trim(),
    customerAddress: document.getElementById("cust-address").value.trim(),
    items: items,
    subTotal: subTotal,
    deliveryFee: deliveryCharge,
    discount: onlineDiscount,
    grandTotal: finalTotal,
    status: "Pending",
    paymentInfo: (paySelect && paySelect.value === "UPI Online") ? "UPI Online (Paid/Check App)" : "Cash on Delivery (COD)",
    gpsLink: document.getElementById("cust-gps-link")?.value || "",
    timestamp: Date.now()
  };

  try {
    await addDoc(collection(db, "orders"), orderData);
    localStorage.setItem("GoNeed_profile", JSON.stringify({
      name: orderData.customerName,
      phone: orderData.customerPhone,
      address: orderData.customerAddress
    }));

    alert("🎉 Order Placed Successfully!");
    cart = {};
    updateFloatingCart();
    closeCheckoutModalUI();
    closeShopMenuUI();
    window.GoNeedNav.resetToHome();
    e.target.reset();
  } catch (error) {
    alert("❌ Error: " + error.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerText = "Place Order";
  }
});

const ordersModal = document.getElementById("orders-modal");
const trackPhoneInput = document.getElementById("track-phone-input");
const customerOrdersList = document.getElementById("customer-orders-list");

function closeOrdersModalUI() {
  ordersModal.classList.add("hidden");
  const navHomeBtn = document.getElementById("nav-home-btn");
  if (navHomeBtn) {
    document.querySelectorAll(".gn-nav-item").forEach(i => i.classList.remove("active"));
    navHomeBtn.classList.add("active");
  }
}

document.getElementById("my-orders-btn").onclick = () => {
  ordersModal.classList.remove("hidden");
  window.GoNeedNav.push("orders", closeOrdersModalUI);
  const saved = localStorage.getItem("GoNeed_user_phone");
  if (saved) { trackPhoneInput.value = saved; loadUserOrders(saved); }
};

document.getElementById("close-orders-modal").onclick = () => {
  closeOrdersModalUI();
  window.GoNeedNav.popUI("orders");
};

document.getElementById("search-orders-btn").onclick = () => {
  const phone = trackPhoneInput.value.trim();
  if (phone.length === 10) { localStorage.setItem("GoNeed_user_phone", phone); loadUserOrders(phone); }
  else alert("Enter valid 10-digit number");
};

function loadUserOrders(phone) {
  customerOrdersList.innerHTML = "<p>Loading...</p>";
  onSnapshot(collection(db, "orders"), (snap) => {
    let list = [];
    snap.forEach(d => { if (d.data().customerPhone === phone) list.push({ id: d.id, ...d.data() }); });
    if (list.length === 0) { customerOrdersList.innerHTML = "<p>No orders found.</p>"; return; }
    list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    customerOrdersList.innerHTML = list.map(o => `
      <div class="cust-order-card">
        <div class="cust-order-top">
          <strong>#${o.id.slice(0, 6).toUpperCase()}</strong>
          <span class="live-status-pill ${o.status === 'Delivered' ? 'delivered' : ''}">${o.status}</span>
        </div>
        <p style="font-size:13px;">${o.items.map(i => i.name + ' x' + i.qty).join(', ')}</p>
        <strong>Total: ₹${o.grandTotal}</strong>
      </div>
    `).join("");
  });
}

window.addEventListener("DOMContentLoaded", () => {
  const savedProfile = JSON.parse(localStorage.getItem("GoNeed_profile") || "null");
  if (savedProfile) {
    document.getElementById("cust-name").value = savedProfile.name || "";
    document.getElementById("cust-phone").value = savedProfile.phone || "";
    document.getElementById("cust-address").value = savedProfile.address || "";
  }
});

const gpsBtn = document.getElementById("get-gps-btn");
const gpsInput = document.getElementById("cust-gps-link");

gpsBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    alert("GPS is not supported on your browser.");
    return;
  }
  gpsBtn.innerText = "⏳ Fetching your exact location...";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      gpsInput.value = pos.coords.latitude + "," + pos.coords.longitude;
      gpsBtn.innerText = "✅ GPS Location Attached!";
      gpsBtn.style.background = "#dcfce7";
    },
    () => {
      gpsBtn.innerText = "❌ Location denied. Please type address clearly.";
    }
  );
});

const paymentSelect = document.getElementById("payment-method");
const upiBox = document.getElementById("upi-payment-box");
const upiPayLink = document.getElementById("upi-pay-link");

paymentSelect.addEventListener("change", () => {
  renderCheckoutModal();
  if (paymentSelect.value === "UPI Online") {
    upiBox.classList.remove("hidden");
    const amount = grandTotalEl.innerText.replace("₹", "");
    const upiId = "piyushgaurav891@oksbi";
    upiPayLink.href = `upi://pay?pa=${upiId}&pn=GoNeed&am=${amount}&cu=INR`;
  } else {
    upiBox.classList.add("hidden");
  }
});

let allShops = [...shopsData];

onSnapshot(collection(db, "shops"), (snapshot) => {
  let liveShops = [];
  snapshot.forEach(docSnap => {
    liveShops.push({ id: docSnap.id, ...docSnap.data() });
  });
  allShops = [...shopsData, ...liveShops];

  const activeCat = (document.querySelector(".pill.active")?.getAttribute("data-cat") || "").toLowerCase();
  if (activeCat.includes("grocer")) {
    renderDirectGroceries(searchInput.value.toLowerCase().trim());
  } else if (activeCat && activeCat !== "all") {
    const rawCat = document.querySelector(".pill.active")?.getAttribute("data-cat");
    renderShops(allShops.filter(s => s.category === rawCat));
  } else {
    renderShops(allShops);
  }
});

onSnapshot(collection(db, "groceries"), (snapshot) => {
  allDirectGroceries = [];
  snapshot.forEach(docSnap => {
    allDirectGroceries.push({ id: docSnap.id, ...docSnap.data() });
  });
  const activeCat = (document.querySelector(".pill.active")?.getAttribute("data-cat") || "").toLowerCase();
  if (activeCat.includes("grocer")) {
    renderDirectGroceries(searchInput.value.toLowerCase().trim());
  }
});

renderShops(shopsData);

(function initPromoSlider() {
  const track = document.getElementById('banner-track');
  const dots = document.querySelectorAll('.b-dot');
  if (!track || !dots.length) return;

  let current = 0;
  const goToSlide = (index) => {
    const slides = track.querySelectorAll('.banner-slide');
    if (!slides.length) return;
    current = index % slides.length;
    track.scrollTo({ left: slides[current].offsetLeft - track.offsetLeft, behavior: 'smooth' });
    dots.forEach((d, i) => d.classList.toggle('active', i === current));
  };

  let autoPlay = setInterval(() => goToSlide(current + 1), 3500);

  track.addEventListener('touchstart', () => clearInterval(autoPlay), { passive: true });
  track.addEventListener('scroll', () => {
    const slideW = track.querySelector('.banner-slide')?.offsetWidth || 1;
    const activeIdx = Math.round(track.scrollLeft / slideW);
    dots.forEach((d, i) => d.classList.toggle('active', i === activeIdx));
  }, { passive: true });

  dots.forEach((dot, i) => {
    dot.addEventListener('click', () => {
      clearInterval(autoPlay);
      goToSlide(i);
    });
  });
})();

/* 3-Tab Bottom Navigation Logic */
(function initThreeTabNav() {
  const navItems = document.querySelectorAll(".gn-nav-item");
  const navHomeBtn = document.getElementById("nav-home-btn");
  const navCartBtn = document.getElementById("nav-cart-btn");
  const navOrdersBtn = document.getElementById("nav-orders-btn");
  const navCartBadge = document.getElementById("nav-cart-badge");
  const topCartCount = document.getElementById("cart-count");

  function setActiveTab(btn) {
    navItems.forEach(item => item.classList.remove("active"));
    if (btn) btn.classList.add("active");
  }

  if (topCartCount && navCartBadge) {
    const syncBadge = () => {
      const num = parseInt(topCartCount.innerText, 10) || 0;
      navCartBadge.innerText = num;
    };
    syncBadge();
    const observer = new MutationObserver(syncBadge);
    observer.observe(topCartCount, { childList: true, characterData: true, subtree: true });
  }

  if (navHomeBtn) {
    navHomeBtn.addEventListener("click", () => {
      setActiveTab(navHomeBtn);
      const oModal = document.getElementById("orders-modal");
      const cModal = document.getElementById("checkout-modal");
      const pView = document.getElementById("profile-view");
      if (oModal) oModal.classList.add("hidden");
      if (cModal) cModal.classList.add("hidden");
      if (pView) pView.classList.add("hidden");
      const menuView = document.getElementById("menu-view");
      const shopsView = document.getElementById("shops-view");
      if (menuView && !menuView.classList.contains("hidden")) {
        menuView.classList.add("hidden");
        shopsView.classList.remove("hidden");
      }
      window.GoNeedNav.resetToHome();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  if (navCartBtn) {
    navCartBtn.addEventListener("click", () => {
      setActiveTab(navCartBtn);
      const count = parseInt(navCartBadge ? navCartBadge.innerText : "0", 10) || 0;
      if (count === 0) {
        alert("Your cart is empty! Add items first.");
        setActiveTab(navHomeBtn);
        return;
      }
      const openCheckoutBtn = document.getElementById("open-checkout-btn");
      if (openCheckoutBtn) openCheckoutBtn.click();
    });
  }

  if (navOrdersBtn) {
    navOrdersBtn.addEventListener("click", () => {
      setActiveTab(navOrdersBtn);
      const myOrdersBtn = document.getElementById("my-orders-btn");
      if (myOrdersBtn) {
        myOrdersBtn.click();
      } else {
        const oModal = document.getElementById("orders-modal");
        if (oModal) oModal.classList.remove("hidden");
      }
    });
  }
})();
/* Zomato-Style Profile & Checkout Auto-Fill Logic */
(function initZomatoStyleProfile() {
  const headerProfileBtn = document.getElementById("header-profile-btn");
  const backFromProfileBtn = document.getElementById("back-from-profile");
  const profileView = document.getElementById("profile-view");
  const shopsView = document.getElementById("shops-view");
  const menuView = document.getElementById("menu-view");
  const profileSaveForm = document.getElementById("profile-save-form");
  const openCheckoutBtn = document.getElementById("open-checkout-btn");
  const profQuickOrders = document.getElementById("prof-quick-orders");
  const profQuickAddress = document.getElementById("prof-quick-address");
  const editFocusBtn = document.getElementById("zp-edit-focus-btn");

  function closeProfileViewUI() {
    if (profileView) profileView.classList.add("hidden");
    if (shopsView) shopsView.classList.remove("hidden");
  }

  function syncProfileData() {
    const savedProfile = JSON.parse(localStorage.getItem("GoNeed_profile") || "null");
    const savedPhone = localStorage.getItem("GoNeed_user_phone") || "";

    const name = (savedProfile && savedProfile.name) || "";
    const phone = (savedProfile && savedProfile.phone) || savedPhone;
    const address = (savedProfile && savedProfile.address) || "";

    const dispName = document.getElementById("profile-display-name");
    const dispPhone = document.getElementById("profile-display-phone");
    const avatarLetter = document.getElementById("profile-avatar-letter");
    if (dispName) dispName.innerText = name || "GoNeed Customer";
    if (dispPhone) dispPhone.innerText = phone ? "+91 " + phone : "Add your mobile number below";
    if (avatarLetter) avatarLetter.innerText = name ? name.charAt(0).toUpperCase() : "G";

    const pName = document.getElementById("prof-name");
    const pPhone = document.getElementById("prof-phone");
    const pAddress = document.getElementById("prof-address");
    if (pName) pName.value = name;
    if (pPhone) pPhone.value = phone;
    if (pAddress) pAddress.value = address;

    const cName = document.getElementById("cust-name");
    const cPhone = document.getElementById("cust-phone");
    const cAddress = document.getElementById("cust-address");
    if (cName && name) cName.value = name;
    if (cPhone && phone) cPhone.value = phone;
    if (cAddress && address) cAddress.value = address;
  }

  syncProfileData();

  if (openCheckoutBtn) {
    openCheckoutBtn.addEventListener("click", syncProfileData);
  }

  if (headerProfileBtn && profileView) {
    headerProfileBtn.addEventListener("click", () => {
      syncProfileData();
      if (shopsView) shopsView.classList.add("hidden");
      if (menuView) menuView.classList.add("hidden");
      profileView.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
      window.GoNeedNav.push("profile", closeProfileViewUI);
    });
  }

  if (backFromProfileBtn && profileView) {
    backFromProfileBtn.addEventListener("click", () => {
      closeProfileViewUI();
      window.GoNeedNav.popUI("profile");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  if (profQuickOrders) {
    profQuickOrders.addEventListener("click", () => {
      const myOrdersBtn = document.getElementById("my-orders-btn");
      if (myOrdersBtn) myOrdersBtn.click();
    });
  }

  if (profQuickAddress) {
    profQuickAddress.addEventListener("click", () => {
      const addrInput = document.getElementById("prof-address");
      if (addrInput) addrInput.focus();
    });
  }

  if (editFocusBtn) {
    editFocusBtn.addEventListener("click", () => {
      const nameInput = document.getElementById("prof-name");
      if (nameInput) nameInput.focus();
    });
  }

  if (profileSaveForm) {
    profileSaveForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("prof-name").value.trim();
      const phone = document.getElementById("prof-phone").value.trim();
      const address = document.getElementById("prof-address").value.trim();

      localStorage.setItem("GoNeed_profile", JSON.stringify({ name, phone, address }));
      localStorage.setItem("GoNeed_user_phone", phone);
      syncProfileData();

      alert("Profile saved! Your details will auto-fill at checkout.");
    });
  }
})();
/* Pharmacy Store Live Logic */
(function initPharmacyStore() {
  const pharmacyBox = document.getElementById("direct-pharmacy-box");
  const pharmacyList = document.getElementById("direct-pharmacy-list");
  const pharmacyCount = document.getElementById("pharmacy-items-count");
  const shopsList = document.getElementById("shops-list");
  const groceriesBox = document.getElementById("direct-groceries-box");
  const mainHeading = document.getElementById("main-list-heading");
  const searchBox = document.getElementById("search-input");

  let allPharmacyItems = [];
  let activePhCat = "All";

  onSnapshot(collection(db, "medicines"), (snapshot) => {
    allPharmacyItems = [];
    snapshot.forEach((docSnap) => {
      allPharmacyItems.push({ id: docSnap.id, ...docSnap.data() });
    });
    const activeMainCat = (document.querySelector(".pill.active")?.getAttribute("data-cat") || "").toLowerCase();
    if (activeMainCat.includes("medicin") || activeMainCat.includes("pharmac")) {
      renderPharmacyItems(searchBox ? searchBox.value.toLowerCase().trim() : "");
    }
  });

  document.querySelectorAll(".ph-cat-box").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".ph-cat-box").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activePhCat = btn.getAttribute("data-phcat") || "All";
      renderPharmacyItems(searchBox ? searchBox.value.toLowerCase().trim() : "");
    });
  });

  document.querySelectorAll(".pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cat = (btn.getAttribute("data-cat") || "").toLowerCase();
      if (cat.includes("medicin") || cat.includes("pharmac")) {
        if (shopsList) shopsList.classList.add("hidden");
        if (groceriesBox) groceriesBox.classList.add("hidden");
        if (pharmacyBox) pharmacyBox.classList.remove("hidden");
        if (mainHeading) mainHeading.innerText = "GoNeed Pharmacy Store";
        renderPharmacyItems(searchBox ? searchBox.value.toLowerCase().trim() : "");
        window.GoNeedNav.push("category", resetCategoryToAllUI);
      } else {
        if (pharmacyBox) pharmacyBox.classList.add("hidden");
        if (mainHeading) {
          mainHeading.innerText = cat.includes("grocer") ? "Daily Groceries in Nigohan" : "Popular Shops Near You";
        }
      }
    });
  });

  if (searchBox) {
    searchBox.addEventListener("input", () => {
      const activeMainCat = (document.querySelector(".pill.active")?.getAttribute("data-cat") || "").toLowerCase();
      if (activeMainCat.includes("medicin") || activeMainCat.includes("pharmac")) {
        renderPharmacyItems(searchBox.value.toLowerCase().trim());
      }
    });
  }

  function renderPharmacyItems(query = "") {
    if (!pharmacyList) return;
    let list = [...allPharmacyItems];

    if (activePhCat && activePhCat !== "All") {
      list = list.filter((i) => (i.subCategory || "First Aid") === activePhCat);
    }
    if (query) {
      list = list.filter((i) =>
        i.name.toLowerCase().includes(query) ||
        (i.subtitle && i.subtitle.toLowerCase().includes(query))
      );
    }

    if (pharmacyCount) pharmacyCount.innerText = `${list.length} Items`;
    pharmacyList.innerHTML = "";

    if (list.length === 0) {
      pharmacyList.innerHTML = "<p style='text-align:center; color:#64748b; padding:20px;'>No pharmacy items found in this category.</p>";
      return;
    }

    list.forEach((item) => {
      const qty = cart[item.id] ? cart[item.id].qty : 0;
      const price = Number(item.price) || 0;
      const mrp = Number(item.mrp) || price;
      const hasDiscount = mrp > price;

      const card = document.createElement("div");
      card.className = "ph-card";
      card.innerHTML = `
        <div class="ph-img-box">
          <img src="${item.image || "icon.png"}" alt="${item.name}">
        </div>
        <div class="ph-info">
          <span class="ph-cat-tag">${item.subCategory || "Pharmacy"}</span>
          <h4 class="ph-title">${item.name}</h4>
          <p class="ph-meta">${item.weight || "1 Pack"}${item.subtitle ? " • " + item.subtitle : ""}</p>
        </div>
        <div class="ph-right">
          <div class="ph-price-wrap">
            <span class="ph-price">₹${price}</span>
            ${hasDiscount ? `<span class="ph-mrp">MRP ₹${mrp}</span>` : ""}
          </div>
          <div id="ph-btn-${item.id}"></div>
        </div>
      `;
      pharmacyList.appendChild(card);
      renderPhButton(item, qty);
    });
  }

  function renderPhButton(item, qty) {
    const box = document.getElementById(`ph-btn-${item.id}`);
    if (!box) return;
    box.innerHTML = "";

    if (qty === 0) {
      const btn = document.createElement("button");
      btn.className = "add-btn";
      btn.innerText = "+ ADD";
      btn.onclick = () => updatePhCart(item, 1);
      box.appendChild(btn);
    } else {
      const controls = document.createElement("div");
      controls.className = "qty-controls";
      controls.innerHTML = `<button>-</button><span>${qty}</span><button>+</button>`;
      const [minusBtn, , plusBtn] = controls.children;
      minusBtn.onclick = () => updatePhCart(item, -1);
      plusBtn.onclick = () => updatePhCart(item, 1);
      box.appendChild(controls);
    }
  }

  function updatePhCart(item, change) {
    if (!cart[item.id]) {
      cart[item.id] = { ...item, qty: 0, shopName: item.shopName || "GoNeed Pharmacy" };
    }
    cart[item.id].qty += change;
    if (cart[item.id].qty <= 0) delete cart[item.id];

    const newQty = cart[item.id] ? cart[item.id].qty : 0;
    renderPhButton(item, newQty);
    updateFloatingCart();
  }
})();
/* Smart WhatsApp Prescription Message (Fixed URL) */
(function initSmartRxWhatsApp() {
  const rxBtn = document.getElementById("ph-upload-rx-btn");
  if (!rxBtn) return;

  rxBtn.addEventListener("click", () => {
    const savedProfile = JSON.parse(localStorage.getItem("GoNeed_profile") || "null");
    const name = (savedProfile && savedProfile.name) || "";
    const address = (savedProfile && savedProfile.address) || "";

    let msg = "Hello GoNeed Pharmacy! I want to order medicines via prescription.\n\n";
    msg += "Name: " + (name || "[Enter Name]") + "\n";
    msg += "Delivery Address: " + (address || "[Enter Address in Nigohan]") + "\n";
    msg += "(Attaching my prescription photo below)";

    const domain = "https://" + "api.whatsapp." + "com/";
    const query = "send" + "?phone=" + "919696918465" + "&text=" + encodeURIComponent(msg);
    window.location.href = domain + query;
  });
})();

/* LIVE CUSTOMER ORDER NOTIFICATIONS & MESSAGE TONE */
(function initCustomerLiveNotifications() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  function requestNotifPermission() {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    document.removeEventListener("click", requestNotifPermission);
  }
  document.addEventListener("click", requestNotifPermission, { once: true });

  window.playGoNeedTone = function () {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(587.33, now);
      osc1.frequency.setValueAtTime(880, now + 0.14);
      gain1.gain.setValueAtTime(0.18, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.46);
    } catch (e) {}
  };

  window.showGoNeedNotification = async function (title, bodyText) {
    window.playGoNeedTone();
    if (!("Notification" in window) || Notification.permission !== "granted") return;

    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        reg.showNotification(title, {
          body: bodyText,
          icon: "/icon.png",
          badge: "/icon.png",
          vibrate: [200, 100, 200]
        });
      } else {
        new Notification(title, { body: bodyText, icon: "/icon.png" });
      }
    } catch (e) {}
  };

  const knownStatuses = {};
  let initialLoadDone = false;

  onSnapshot(collection(db, "orders"), (snap) => {
    const savedProfile = JSON.parse(localStorage.getItem("GoNeed_profile") || "null");
    const myPhone = (savedProfile && savedProfile.phone) || localStorage.getItem("GoNeed_user_phone") || "";
    if (!myPhone) return;

    snap.forEach((docSnap) => {
      const o = docSnap.data();
      if (o.customerPhone !== myPhone) return;

      const id = docSnap.id;
      const currentStatus = o.status || "Pending";
      const riderAssigned = o.riderId ? "assigned" : "unassigned";
      const stateSignature = `${currentStatus}_${riderAssigned}`;

      if (!initialLoadDone) {
        knownStatuses[id] = stateSignature;
        return;
      }

      if (!(id in knownStatuses)) {
        knownStatuses[id] = stateSignature;
        window.showGoNeedNotification(
          "Order Placed! 🎉",
          `Your GoNeed order of ₹${o.grandTotal} has been received.`
        );
      } else if (knownStatuses[id] !== stateSignature) {
        const prevSig = knownStatuses[id];
        knownStatuses[id] = stateSignature;

        if (currentStatus === "Cancelled") {
          window.showGoNeedNotification("Order Cancelled", "Your order was cancelled. Contact support if needed.");
        } else if (currentStatus === "Delivered") {
          window.showGoNeedNotification("Order Delivered! ✅", "Your GoNeed order has been delivered. Enjoy!");
        } else if (currentStatus === "Out for Delivery") {
          window.showGoNeedNotification("Out for Delivery! 🛵", "Our rider is on the way with your order!");
        } else if (prevSig.endsWith("_unassigned") && stateSignature.endsWith("_assigned")) {
          window.showGoNeedNotification("Rider Assigned 🛵", "A GoNeed delivery partner has accepted your delivery.");
        } else if (currentStatus === "Preparing" || currentStatus === "Accepted") {
          window.showGoNeedNotification("Order Accepted by Shop 👨‍🍳", "The shop has accepted your order and started preparing it.");
        }
      }
    });

    initialLoadDone = true;
  });
})();
