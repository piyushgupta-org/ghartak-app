// 1. Admin PIN Protection
const ADMIN_PIN = "1234"; 

if (sessionStorage.getItem("isAdminLoggedIn") !== "true") {
    const enteredPin = prompt("🔒 Enter Admin PIN to access live orders:");
    if (enteredPin === ADMIN_PIN) {
        sessionStorage.setItem("isAdminLoggedIn", "true");
    } else {
        document.body.innerHTML = "<h2 style='text-align:center; margin-top:50px; color:red;'>❌ Access Denied! Wrong PIN.</h2>";
        throw new Error("Unauthorized access");
    }
}

import { db, collection, addDoc, onSnapshot, doc, updateDoc, setDoc } from "./firebase-config.js";

const ordersListEl = document.getElementById("admin-orders-list");
const totalOrdersEl = document.getElementById("total-orders-count");
const pendingOrdersEl = document.getElementById("pending-orders-count");
const dateFilterInput = document.getElementById("order-date-filter");

// 2. Single Ringtone Alarm Setup
let previousOrderCount = null;
const orderAlarm = new Audio("ring.mp3");
orderAlarm.loop = false;

function playOrderRing() {
    orderAlarm.currentTime = 0;
    orderAlarm.play().catch(() => {
        console.log("Tap anywhere on the screen once to enable ringtone.");
    });
}

// 3. Default Today Date Setup (YYYY-MM-DD)
let allOrdersCache = [];
const todayStr = new Date().toLocaleDateString('en-CA');
if (dateFilterInput) dateFilterInput.value = todayStr;

if (dateFilterInput) {
    dateFilterInput.addEventListener("change", () => renderFilteredOrders());
}

const todayBtn = document.getElementById("today-orders-btn");
if (todayBtn) {
    todayBtn.addEventListener("click", () => {
        dateFilterInput.value = todayStr;
        renderFilteredOrders();
    });
}

const allDatesBtn = document.getElementById("all-orders-btn");
if (allDatesBtn) {
    allDatesBtn.addEventListener("click", () => {
        dateFilterInput.value = "";
        renderFilteredOrders();
    });
}

// 4. Live Orders Listener
onSnapshot(collection(db, "orders"), (snapshot) => {
    let orders = [];
    snapshot.forEach(docSnap => {
        orders.push({ id: docSnap.id, ...docSnap.data() });
    });

    orders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    if (previousOrderCount !== null && orders.length > previousOrderCount) {
        playOrderRing();
    }
    previousOrderCount = orders.length;

    allOrdersCache = orders;
    renderFilteredOrders();
}, (error) => {
    ordersListEl.innerHTML = `<p style="color:red;">Database Error: ${error.message}</p>`;
});

// 5. Render Orders Filtered by Date with Time
function renderFilteredOrders() {
    const selectedDate = dateFilterInput ? dateFilterInput.value : "";

    const filtered = selectedDate
        ? allOrdersCache.filter(o => o.timestamp && new Date(o.timestamp).toLocaleDateString('en-CA') === selectedDate)
        : allOrdersCache;

    ordersListEl.innerHTML = "";
    totalOrdersEl.innerText = filtered.length;
    pendingOrdersEl.innerText = filtered.filter(o => o.status !== "Delivered").length;

    if (filtered.length === 0) {
        ordersListEl.innerHTML = `<p style="text-align:center; color:#64748b; padding:20px;">No orders found for ${selectedDate || "any date"}.</p>`;
        return;
    }

    filtered.forEach((order) => {
        const orderDateObj = order.timestamp ? new Date(order.timestamp) : null;
        const orderTime = orderDateObj ? orderDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "";
        const orderDateLabel = orderDateObj ? orderDateObj.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : "";

        const itemsHTML = order.items.map(item =>
            `<div>• <strong>${item.shopName}:</strong> ${item.name} x ${item.qty} (₹${item.price * item.qty})</div>`
        ).join("");

        const card = document.createElement("div");
        card.className = `order-card ${order.status === "Delivered" ? "delivered" : ""}`;

        card.innerHTML = `
            <div class="order-top">
                <div>
                    <strong>Order #${order.id.slice(0, 6).toUpperCase()}</strong>
                    <span style="display:block; font-size:12px; color:#475569; margin-top:2px;">🕒 ${orderDateLabel}, ${orderTime}</span>
                </div>
                <span class="status-badge">${order.status}</span>
            </div>
            <div class="customer-info">
                <strong>Customer:</strong> ${order.customerName} <br>
                <strong>Phone:</strong> ${order.customerPhone} <br>
                <strong>Address:</strong> ${order.customerAddress}
            </div>
            <div class="items-box">
                ${itemsHTML}
                <hr style="margin: 6px 0; border: 0; border-top: 1px dashed #ccc;">
                <strong>Grand Total: ₹${order.grandTotal}</strong> <br>
                <span style="color: #059669; font-weight: bold;">Payment: ${order.paymentInfo || "Cash on Delivery (COD)"}</span>
            </div>
            <div class="order-actions">
                <a href="tel:${order.customerPhone}" class="btn btn-call">📞 Call Customer</a>
                ${order.gpsLink ? `<a href="#" data-coords="${order.gpsLink}" class="btn map-link-btn" target="_blank" style="background:#f59e0b; color:#fff; text-decoration:none;">🗺️ Open Map</a>` : ""}
                ${order.status === "Pending" ? `<button class="btn btn-dispatch" data-id="${order.id}">🛵 Out for Delivery</button>` : ""}
                ${order.status !== "Delivered" ? `<button class="btn btn-deliver" data-id="${order.id}">✅ Mark Delivered</button>` : ""}
            </div>
        `;

        ordersListEl.appendChild(card);
    });

    document.querySelectorAll(".map-link-btn").forEach(link => {
        const coords = link.getAttribute("data-coords");
        link.href = "https://" + "www." + "google." + "com/maps?q=" + coords;
    });

    document.querySelectorAll(".btn-dispatch").forEach(btn => {
        btn.addEventListener("click", async (e) => {
            const id = e.target.getAttribute("data-id");
            await updateDoc(doc(db, "orders", id), { status: "Out for Delivery" });
        });
    });

    document.querySelectorAll(".btn-deliver").forEach(btn => {
        btn.addEventListener("click", async (e) => {
            const id = e.target.getAttribute("data-id");
            await updateDoc(doc(db, "orders", id), { status: "Delivered" });
        });
    });
}

// 6. Add New Shop Form Handler (If present on page)
const addShopForm = document.getElementById("add-shop-form");
if (addShopForm) {
    addShopForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("new-shop-name").value.trim();
        const category = document.getElementById("new-shop-cat").value;
        const deliveryTime = document.getElementById("new-shop-time").value.trim();
        const image = document.getElementById("new-shop-img").value.trim();
        const rawMenu = document.getElementById("new-shop-menu").value.trim();

        const menu = rawMenu.split("\n").map((line, index) => {
            const parts = line.split("-");
            const itemName = parts[0] ? parts[0].trim() : "Item";
            const itemPrice = parts[1] ? parseInt(parts[1].trim()) : 50;
            return { id: "item_" + Date.now() + "_" + index, name: itemName, price: itemPrice };
        });

        await addDoc(collection(db, "shops"), {
            name, category, deliveryTime, image, rating: "4.5", menu
        });

        alert("✅ New Shop Published Live!");
        e.target.reset();
    });
}
