import { db, collection, addDoc, onSnapshot, doc, updateDoc, setDoc, deleteDoc } from "./firebase-config.js";


const ordersListEl = document.getElementById("admin-orders-list");
const totalOrdersEl = document.getElementById("total-orders-count");
const pendingOrdersEl = document.getElementById("pending-orders-count");

let previousOrderCount = null;
const orderAlarm = new Audio("ring.mp3");
orderAlarm.loop = false;

function playOrderRing() {
     orderAlarm.currentTime = 0;
    orderAlarm.play().catch(() => {
        console.log("Tap anywhere on the screen once to enable ringtone.");
    });
}




onSnapshot(collection(db, "orders"), (snapshot) => {
    ordersListEl.innerHTML = "";
    let totalCount = 0;
    let pendingCount = 0;

    if (snapshot.empty) {
        ordersListEl.innerHTML = "<p>No orders yet. Waiting for customers...</p>";
        totalOrdersEl.innerText = "0";
        pendingOrdersEl.innerText = "0";
        return;
    }

    let orders = [];
    snapshot.forEach(docSnap => {
        orders.push({ id: docSnap.id, ...docSnap.data() });
    });

    orders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    orders.forEach((order) => {
        totalCount++;
        if (order.status !== "Delivered") pendingCount++;

        const itemsHTML = order.items.map(item => 
            `<div>• <strong>${item.shopName}:</strong> ${item.name} x ${item.qty} (₹${item.price * item.qty})</div>`
        ).join("");

        const card = document.createElement("div");
        card.className = `order-card ${order.status === "Delivered" ? "delivered" : ""}`;

        card.innerHTML = `
            <div class="order-top">
                <strong>Order #${order.id.slice(0, 6).toUpperCase()}</strong>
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

    totalOrdersEl.innerText = totalCount;
        // अगर ऑर्डर की गिनती पहले से बढ़ी है, तो रिंग बजाओ!
    if (previousOrderCount !== null && totalCount > previousOrderCount) {
        playOrderRing();
    }
    previousOrderCount = totalCount;

    pendingOrdersEl.innerText = pendingCount;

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
        document.querySelectorAll(".map-link-btn").forEach(link => {
    const coords = link.getAttribute("data-coords");
    link.href = "https://" + "www." + "google." + "com/maps?q=" + coords;
});

    });
}, (error) => {
    ordersListEl.innerHTML = `<p style="color:red;">Database Error: ${error.message}</p>`;
});

// Add New Shop to Firebase
document.getElementById("add-shop-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("new-shop-name").value.trim();
    const category = document.getElementById("new-shop-cat").value;
    const deliveryTime = document.getElementById("new-shop-time").value.trim();
    const image = document.getElementById("new-shop-img").value.trim();
    const rawMenu = document.getElementById("new-shop-menu").value.trim();

    // हर लाइन को "आइटम का नाम - कीमत" में बदलें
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

