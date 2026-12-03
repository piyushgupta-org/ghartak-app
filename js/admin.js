import { db, collection, onSnapshot, doc, updateDoc } from "./firebase-config.js";

const ordersListEl = document.getElementById("admin-orders-list");
const totalOrdersEl = document.getElementById("total-orders-count");
const pendingOrdersEl = document.getElementById("pending-orders-count");
let previousOrderCount = null;

// नया ऑर्डर आने पर तेज़ घंटी (Ring) बजाने का फ़ंक्शन
function playOrderRing() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const notes = new Array(880, 1100, 880, 1320); // तेज़ अलार्म टोन
        notes.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.25);
            gain.gain.setValueAtTime(0.5, ctx.currentTime + i * 0.25);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(ctx.currentTime + i * 0.25);
            osc.stop(ctx.currentTime + i * 0.25 + 0.22);
        });
    } catch (e) {
        console.log("Audio blocked until screen tap");
    }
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
