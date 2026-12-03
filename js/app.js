import { db, collection, addDoc, onSnapshot } from "./firebase-config.js";


let cart = {};
let currentShop = null;
const DELIVERY_FEE = 20;

const shopsView = document.getElementById("shops-view");
const menuView = document.getElementById("menu-view");
const shopsListEl = document.getElementById("shops-list");
const menuListEl = document.getElementById("menu-list");
const selectedShopHeader = document.getElementById("selected-shop-header");
const searchInput = document.getElementById("search-input");

const floatingCart = document.getElementById("floating-cart");
const cartCountEl = document.getElementById("cart-count");
const cartTotalEl = document.getElementById("cart-total");

const checkoutModal = document.getElementById("checkout-modal");
const checkoutItemsEl = document.getElementById("checkout-items");
const subTotalEl = document.getElementById("sub-total");
const grandTotalEl = document.getElementById("grand-total");

function renderShops(shops) {
    shopsListEl.innerHTML = "";
    if (shops.length === 0) {
        shopsListEl.innerHTML = "<p style='text-align:center; color:#64748b; padding:20px;'>No shops or items found.</p>";
        return;
    }

    shops.forEach(shop => {
        const card = document.createElement("div");
        card.className = "shop-card";
        card.innerHTML = `
            <div class="shop-img-wrapper">
                <img src="${shop.image}" alt="${shop.name}">
                <span class="delivery-pill">⏱️ ${shop.deliveryTime}</span>
            </div>
            <div class="shop-info">
                <div class="shop-title-row">
                    <h3 class="shop-name">${shop.name}</h3>
                    <span class="rating-badge">★ ${shop.rating}</span>
                </div>
                <p class="shop-meta">${shop.category}</p>
            </div>
        `;
        card.addEventListener("click", () => openShopMenu(shop));
        shopsListEl.appendChild(card);
    });
}

// कैटेगरी फ़िल्टर बटन्स का लॉजिक
document.querySelectorAll(".pill").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".pill").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");

        const category = btn.getAttribute("data-cat");
        if (category === "All") {
            renderShops(allShops);
        } else {
            const filtered = shopsData.filter(shop => shop.category === category);
            renderShops(filtered);
        }
    });
});

function openShopMenu(shop) {
    currentShop = shop;
    shopsView.classList.add("hidden");
    menuView.classList.remove("hidden");

    selectedShopHeader.innerHTML = `
        <h2>${shop.name}</h2>
        <p class="shop-meta">${shop.category} • Delivery in ${shop.deliveryTime}</p>
    `;
    renderMenuItems(shop.menu);
}

function renderMenuItems(menu) {
    menuListEl.innerHTML = "";
    menu.forEach(item => {
        const qty = cart[item.id] ? cart[item.id].qty : 0;
        const itemDiv = document.createElement("div");
        itemDiv.className = "menu-item";
        itemDiv.innerHTML = `
            <div class="item-details">
                <span class="veg-icon"></span>
                <h4>${item.name}</h4>
                <p class="item-price">₹${item.price}</p>
            </div>
            <div id="btn-container-${item.id}"></div>
        `;
        menuListEl.appendChild(itemDiv);
        renderButtonControls(item, qty);
    });
}

function renderButtonControls(item, qty) {
    const container = document.getElementById(`btn-container-${item.id}`);
    if (!container) return;
    container.innerHTML = "";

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

    if (!cart[itemId]) {
        cart[itemId] = { ...item, qty: 0, shopName: currentShop.name };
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
    menuView.classList.add("hidden");
    shopsView.classList.remove("hidden");
});


//search vala part

searchInput.addEventListener("input", (e) => {
    const query = e.target.value.toLowerCase();
    const filtered = allShops.filter(shop => 
        shop.name.toLowerCase().includes(query) || 
        shop.menu.some(m => m.name.toLowerCase().includes(query))
    );
    renderShops(filtered);
});

function renderCheckoutModal() {
    const items = Object.values(cart);
    if (items.length === 0) {
        checkoutModal.classList.add("hidden");
        return;
    }

    checkoutItemsEl.innerHTML = "";
    let subTotal = 0;

    items.forEach(item => {
        const itemTotal = item.price * item.qty;
        subTotal += itemTotal;
        checkoutItemsEl.innerHTML += `
            <div class="checkout-item-row" style="align-items:center;">
                <div style="flex:1;">
                    <strong style="font-size:14px;">${item.name}</strong>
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

    subTotalEl.innerText = `₹${subTotal}`;
    grandTotalEl.innerText = `₹${subTotal + DELIVERY_FEE}`;
    checkoutModal.classList.remove("hidden");
}

window.changeCartFromModal = (itemId, change) => {
    if (!cart[itemId]) return;
    cart[itemId].qty += change;
    if (cart[itemId].qty <= 0) delete cart[itemId];

    updateFloatingCart();
    if (currentShop) renderMenuItems(currentShop.menu);
    renderCheckoutModal();
};

document.getElementById("open-checkout-btn").addEventListener("click", renderCheckoutModal);

document.getElementById("close-checkout").addEventListener("click", () => {
    checkoutModal.classList.add("hidden");
});

document.getElementById("order-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("submit-order-btn");
    submitBtn.disabled = true;
    submitBtn.innerText = "Placing Order...";

    const items = Object.values(cart);
    const subTotal = items.reduce((sum, item) => sum + (item.price * item.qty), 0);

    const orderData = {
        customerName: document.getElementById("cust-name").value,
        customerPhone: document.getElementById("cust-phone").value,
        customerAddress: document.getElementById("cust-address").value,
        items: items,
        subTotal: subTotal,
        deliveryFee: DELIVERY_FEE,
        grandTotal: subTotal + DELIVERY_FEE,
        status: "Pending",
        paymentInfo: paymentSelect.value === "UPI Online" ? "UPI Online (Check PhonePe/GPay)" : "Cash on Delivery (COD)",
        gpsLink: document.getElementById("cust-gps-link").value,
        timestamp: Date.now()
    };

    try {
        await addDoc(collection(db, "orders"), orderData);
        localStorage.setItem("ghartak_profile", JSON.stringify({
    name: orderData.customerName,
    phone: orderData.customerPhone,
    address: orderData.customerAddress
}));

        alert("🎉 Order Placed Successfully!");
        
        cart = {};
        updateFloatingCart();
        checkoutModal.classList.add("hidden");
        menuView.classList.add("hidden");
        shopsView.classList.remove("hidden");
        e.target.reset();
    } catch (error) {
        alert("❌ Error: " + error.message);
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerText = "Place Order (Cash on Delivery)";
    }
});

const ordersModal = document.getElementById("orders-modal");
const trackPhoneInput = document.getElementById("track-phone-input");
const customerOrdersList = document.getElementById("customer-orders-list");

document.getElementById("my-orders-btn").onclick = () => {
    ordersModal.classList.remove("hidden");
    const saved = localStorage.getItem("ghartak_user_phone");
    if (saved) { trackPhoneInput.value = saved; loadUserOrders(saved); }
};

document.getElementById("close-orders-modal").onclick = () => ordersModal.classList.add("hidden");

document.getElementById("search-orders-btn").onclick = () => {
    const phone = trackPhoneInput.value.trim();
    if (phone.length === 10) { localStorage.setItem("ghartak_user_phone", phone); loadUserOrders(phone); }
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

// 1. Auto-Fill Saved Customer Details (Smart Login)
window.addEventListener("DOMContentLoaded", () => {
    const savedProfile = JSON.parse(localStorage.getItem("ghartak_profile") || "null");
    if (savedProfile) {
        document.getElementById("cust-name").value = savedProfile.name || "";
        document.getElementById("cust-phone").value = savedProfile.phone || "";
        document.getElementById("cust-address").value = savedProfile.address || "";
    }
});

// 2. Capture Live GPS Location (₹0 Google Maps Link)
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
    if (paymentSelect.value === "UPI Online") {
        upiBox.classList.remove("hidden");
        const amount = grandTotalEl.innerText.replace("₹", "");
        const upiId = "piyushgaurav891@oksbi"; // यहाँ अपनी असली UPI ID डालें
        upiPayLink.href = `upi://pay?pa=${upiId}&pn=GharTak&am=${amount}&cu=INR`;
    } else {
        upiBox.classList.add("hidden");
    }
});

// Load Live Shops from Firebase + Static Shops
let allShops = [...shopsData];

onSnapshot(collection(db, "shops"), (snapshot) => {
    let liveShops = [];
    snapshot.forEach(docSnap => {
        liveShops.push({ id: docSnap.id, ...docSnap.data() });
    });
    allShops = [...shopsData, ...liveShops];
    renderShops(allShops);
});





renderShops(shopsData);
