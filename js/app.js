import { db, collection, addDoc } from "./firebase-config.js";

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
            renderShops(shopsData);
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

searchInput.addEventListener("input", (e) => {
    const query = e.target.value.toLowerCase();
    const filtered = shopsData.filter(shop => 
        shop.name.toLowerCase().includes(query) || 
        shop.menu.some(m => m.name.toLowerCase().includes(query))
    );
    renderShops(filtered);
});

document.getElementById("open-checkout-btn").addEventListener("click", () => {
    const items = Object.values(cart);
    checkoutItemsEl.innerHTML = "";
    let subTotal = 0;

    items.forEach(item => {
        const itemTotal = item.price * item.qty;
        subTotal += itemTotal;
        checkoutItemsEl.innerHTML += `
            <div class="checkout-item-row">
                <span>${item.name} x ${item.qty}</span>
                <strong>₹${itemTotal}</strong>
            </div>
        `;
    });

    subTotalEl.innerText = `₹${subTotal}`;
    grandTotalEl.innerText = `₹${subTotal + DELIVERY_FEE}`;
    checkoutModal.classList.remove("hidden");
});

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
        timestamp: Date.now()
    };

    try {
        await addDoc(collection(db, "orders"), orderData);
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

renderShops(shopsData);
