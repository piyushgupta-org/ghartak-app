import { db, collection, addDoc, query, where, getDocs, onSnapshot, doc, updateDoc } from "./firebase-config.js";

let currentRider = JSON.parse(localStorage.getItem("GoNeed_rider")) || null;

if (currentRider) {
  showDashboard();
}

window.toggleAuthForm = function(type) {
  document.getElementById("loginFormBox").style.display = type === "login" ? "block" : "none";
  document.getElementById("signupFormBox").style.display = type === "signup" ? "block" : "none";
};

window.riderSignup = async function() {
  const name = document.getElementById("regName").value.trim();
  const phone = document.getElementById("regPhone").value.trim();
  const password = document.getElementById("regPass").value.trim();

  if (!name || phone.length < 10 || !password) {
    return alert("Please enter valid Name, 10-digit Mobile Number, and Password.");
  }

  const q = query(collection(db, "riders"), where("phone", "==", phone));
  const existing = await getDocs(q);
  if (!existing.empty) {
    return alert("Mobile number already registered. Please Login.");
  }

  await addDoc(collection(db, "riders"), {
    name,
    phone,
    password,
    status: "Pending",
    createdAt: Date.now()
  });

  alert("Account created! Please wait for Admin approval.");
  toggleAuthForm("login");
};

window.riderLogin = async function() {
  const phone = document.getElementById("loginPhone").value.trim();
  const password = document.getElementById("loginPass").value.trim();

  if (!phone || !password) return alert("Please enter Mobile Number and Password.");

  const q = query(collection(db, "riders"), where("phone", "==", phone), where("password", "==", password));
  const snap = await getDocs(q);

  if (snap.empty) return alert("Invalid Mobile Number or Password.");

  const riderDoc = snap.docs[0];
  const riderData = riderDoc.data();

  if (riderData.status !== "Approved") {
    return alert("Your account is pending Admin approval.");
  }

  currentRider = { id: riderDoc.id, name: riderData.name, phone: riderData.phone };
  localStorage.setItem("GoNeed_rider", JSON.stringify(currentRider));
  showDashboard();
};

window.riderLogout = function() {
  localStorage.removeItem("GoNeed_rider");
  location.reload();
};

function showDashboard() {
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("riderDashboard").style.display = "block";
  document.getElementById("welcomeRiderName").innerText = "🛵 " + currentRider.name;
  loadLiveOrders();
  loadMyStats();
}

function loadLiveOrders() {
  const todayStr = new Date().toLocaleDateString('en-CA');

  onSnapshot(collection(db, "orders"), (snapshot) => {
    const listEl = document.getElementById("riderOrdersList");
    listEl.innerHTML = "";
    let orders = [];

    snapshot.forEach(docSnap => orders.push({ id: docSnap.id, ...docSnap.data() }));
    orders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    orders.forEach((o) => {
      const orderDate = o.timestamp ? new Date(o.timestamp).toLocaleDateString('en-CA') : todayStr;
      if (orderDate !== todayStr) return;

      const status = (o.status || "Pending").toLowerCase();
      const rejectedList = o.rejectedBy || [];

      if (status === "delivered" || status === "cancelled") return;
      if (o.riderId && o.riderId !== currentRider.id) return;
      if (rejectedList.includes(currentRider.id)) return;

      const mapUrl = o.gpsLink ? ("https://" + "www.google." + "com/maps?q=" + o.gpsLink) : "";
      const timeStr = o.timestamp ? new Date(o.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "";
      const shopBadge = o.shopReady ? `<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:8px; font-size:11px; font-weight:700;">📦 Ready at Shop</span>` : "";

      listEl.innerHTML += `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>👤 ${o.customerName || "Customer"}</strong>
            <span style="color:#d97706; font-weight:bold;">${o.status} (${timeStr})</span>
          </div>
          <p style="margin:6px 0; font-size:14px;">📍 ${o.customerAddress || "No Address"}</p>
          <p style="margin:6px 0; font-weight:bold; color:#059669;">💰 Total: ₹${o.grandTotal || 0} (${o.paymentInfo || "COD"}) ${shopBadge}</p>
          <div>
            <a href="tel:${o.customerPhone}" class="btn" style="background:#3b82f6;">📞 Call</a>
            ${mapUrl ? `<a href="${mapUrl}" target="_blank" class="btn" style="background:#f59e0b;">🗺️ Map</a>` : ""}
            ${!o.riderId ? `
              <button onclick="acceptOrder('${o.id}')" class="btn" style="background:#8b5cf6;">✅ Accept Delivery</button>
              <button onclick="rejectOrder('${o.id}')" class="btn" style="background:#ef4444;">❌ Reject</button>
            ` : (status !== "out for delivery" ? `
              <button onclick="pickupOrder('${o.id}')" class="btn" style="background:#0284c7;">📦 Picked Up</button>
            ` : `
              <button onclick="showQR('${o.grandTotal}', '${o.id}')" class="btn" style="background:#0284c7;">📱 Show QR</button>
              <button onclick="deliverOrder('${o.id}')" class="btn" style="background:#10b981;">✅ Delivered</button>
            `)}
          </div>
        </div>`;
    });

    if (listEl.innerHTML === "") listEl.innerHTML = "<p style='color:#666;'>No live delivery orders for today.</p>";
  });
}

function loadMyStats() {
  const todayStr = new Date().toLocaleDateString('en-CA');
  onSnapshot(collection(db, "orders"), (snapshot) => {
    let count = 0;
    let total = 0;
    snapshot.forEach((docSnap) => {
      const o = docSnap.data();
      const orderDate = o.timestamp ? new Date(o.timestamp).toLocaleDateString('en-CA') : "";
      if (orderDate === todayStr && o.riderId === currentRider.id && (o.status || "").toLowerCase() === "delivered") {
        count++;
        total += Number(o.grandTotal || 0);
      }
    });
    document.getElementById("myDeliveredCount").innerText = count;
    document.getElementById("myTotalCollection").innerText = "₹" + total;
  });
}

window.acceptOrder = async function(id) {
  await updateDoc(doc(db, "orders", id), {
    riderId: currentRider.id,
    riderName: currentRider.name
  });
};

window.pickupOrder = async function(id) {
  await updateDoc(doc(db, "orders", id), {
    status: "Out for Delivery"
  });
};

window.rejectOrder = async function(id) {
  if (confirm("Reject this order?")) {
    const snap = await getDocs(query(collection(db, "orders")));
    let currentRejected = [];
    snap.forEach(d => { if (d.id === id) currentRejected = d.data().rejectedBy || []; });
    if (!currentRejected.includes(currentRider.id)) currentRejected.push(currentRider.id);
    await updateDoc(doc(db, "orders", id), { rejectedBy: currentRejected });
  }
};

window.deliverOrder = async function(id) {
  if (confirm("Confirm order delivered and payment collected?")) {
    await updateDoc(doc(db, "orders", id), {
      status: "Delivered",
      deliveredAt: Date.now()
    });
  }
};

window.showQR = function(amount, orderId) {
  const adminUpiId = "piyushgaurav891@oksbi";
  const upiUrl = `upi://pay?pa=${adminUpiId}&pn=GoNeed&am=${amount}&cu=INR&tn=Order_${orderId}`;
  const qrApi = "https://" + "api.qrserver." + "com/v1/create-qr-code/?size=200x200&data=";
  document.getElementById("qrAmountText").innerText = `Amount: ₹${amount}`;
  document.getElementById("qrcode").innerHTML = `<img src="${qrApi + encodeURIComponent(upiUrl)}" style="width:200px; height:200px;" />`;
  document.getElementById("qrModal").style.display = "flex";
};

/* =========================================================
   RIDER NEW DELIVERY ALERT TONE & MOBILE NOTIFICATION
   ========================================================= */
(function initRiderDeliveryAlerts() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  document.addEventListener("click", () => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, { once: true });

  function playRiderHorn() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      [0, 0.25].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(660, now + offset);
        osc.frequency.setValueAtTime(990, now + offset + 0.1);
        gain.gain.setValueAtTime(0.25, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.21);
      });
    } catch (e) {}
  }

  async function notifyRider(title, bodyText) {
    playRiderHorn();
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        reg.showNotification(title, {
          body: bodyText,
          icon: "/delivery.png",
          badge: "/delivery.png",
          vibrate: [250, 100, 250]
        });
      }
    } catch (e) {}
  }

  const knownOrders = {};
  let riderScanDone = false;

  onSnapshot(collection(db, "orders"), (snap) => {
    snap.forEach((docSnap) => {
      const id = docSnap.id;
      const o = docSnap.data();
      const stateKey = `${o.status || "Pending"}_${o.shopReady ? "ready" : "wait"}`;

      if (!riderScanDone) {
        knownOrders[id] = stateKey;
        return;
      }

      if (!(id in knownOrders) && o.status !== "Delivered" && o.status !== "Cancelled") {
        knownOrders[id] = stateKey;
        notifyRider(
          "New Delivery Request! 🛵",
          `Order #${id.slice(0, 6).toUpperCase()} • ₹${o.grandTotal} — Customer: ${o.customerName}.`
        );
      } else if (knownOrders[id] !== stateKey) {
        knownOrders[id] = stateKey;
        if (o.shopReady && o.status !== "Delivered" && o.status !== "Cancelled") {
          notifyRider(
            "Order Ready for Pickup! 📦",
            `Order #${id.slice(0, 6).toUpperCase()} is packed and ready at the shop.`
          );
        }
      }
    });

    riderScanDone = true;
  });
})();
