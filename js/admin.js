// 1. Admin PIN Protection
// const ADMIN_PIN = "1234"; 

// if (sessionStorage.getItem("isAdminLoggedIn") !== "true") {
//   const enteredPin = prompt("🔒 Enter Admin PIN:");
//   if (enteredPin === ADMIN_PIN) {
//     sessionStorage.setItem("isAdminLoggedIn", "true");
//   } else {
//     document.body.innerHTML = "<h2 style='text-align:center; margin-top:50px; color:red;'>❌ Wrong PIN</h2>";
//     throw new Error("Unauthorized");
//   }
// }

import { db, collection, addDoc, onSnapshot, doc, updateDoc, deleteDoc } from "./firebase-config.js";

const ordersListEl = document.getElementById("admin-orders-list");
const totalOrdersEl = document.getElementById("total-orders-count");
const pendingOrdersEl = document.getElementById("pending-orders-count");
const dateFilterInput = document.getElementById("order-date-filter");

// 2. Single Ringtone Setup
let previousOrderCount = null;
const orderAlarm = new Audio("ring.mp3");
orderAlarm.loop = false;

function playOrderRing() {
  orderAlarm.currentTime = 0;
  orderAlarm.play().catch(() => {});
}

// 3. Date Filter Setup
let allOrdersCache = [];
const todayStr = new Date().toLocaleDateString('en-CA');
dateFilterInput.value = todayStr;

dateFilterInput.onchange = () => renderFilteredOrders();
document.getElementById("today-orders-btn").onclick = () => {
  dateFilterInput.value = todayStr;
  renderFilteredOrders();
};

// 4. Live Orders Listener
onSnapshot(collection(db, "orders"), (snapshot) => {
  let orders = [];
  snapshot.forEach(docSnap => orders.push({ id: docSnap.id, ...docSnap.data() }));
  orders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (previousOrderCount !== null && orders.length > previousOrderCount) {
    playOrderRing();
  }
  previousOrderCount = orders.length;
  allOrdersCache = orders;
  renderFilteredOrders();
});

function renderFilteredOrders() {
  const selectedDate = dateFilterInput.value;
  const filtered = selectedDate
    ? allOrdersCache.filter(o => o.timestamp && new Date(o.timestamp).toLocaleDateString('en-CA') === selectedDate)
    : allOrdersCache;

  ordersListEl.innerHTML = "";
  totalOrdersEl.innerText = filtered.length;
  pendingOrdersEl.innerText = filtered.filter(o => o.status !== "Delivered").length;

  if (filtered.length === 0) {
    ordersListEl.innerHTML = `<p style="text-align:center; color:#64748b; padding:15px;">No orders for ${selectedDate}.</p>`;
    return;
  }

  filtered.forEach((order) => {
    const dObj = order.timestamp ? new Date(order.timestamp) : null;
    const timeStr = dObj ? dObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "";
    const dateStr = dObj ? dObj.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : "";

    const itemsHTML = order.items.map(item =>
      `<div>• <strong>${item.shopName}:</strong> ${item.name} x ${item.qty} (₹${item.price * item.qty})</div>`
    ).join("");

    const card = document.createElement("div");
    card.className = `order-card ${order.status === "Delivered" ? "delivered" : ""}`;
    card.innerHTML = `
      <div class="order-top">
        <div>
          <strong>Order #${order.id.slice(0, 6).toUpperCase()}</strong>
          <span style="display:block; font-size:12px; color:#475569;">🕒 ${dateStr}, ${timeStr}</span>
        </div>
        <span class="status-badge">${order.status} ${order.riderName ? `(${order.riderName} 🛵)` : ""}</span>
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
        <span style="color: #059669; font-weight: bold;">Payment: ${order.paymentInfo || "COD"}</span>
      </div>
      <div class="order-actions">
        <a href="tel:${order.customerPhone}" class="btn btn-call">📞 Call</a>
        ${order.gpsLink ? `<a href="#" data-coords="${order.gpsLink}" class="btn map-link-btn" target="_blank" style="background:#f59e0b; color:#fff; text-decoration:none;">🗺️ Map</a>` : ""}
        <button onclick="showPaymentQR('${order.grandTotal}', '${order.id}')" class="btn" style="background:#007bff; color:#fff; border:none; cursor:pointer;">📱 Show QR</button>
        ${order.status === "Pending" ? `<button class="btn btn-dispatch" data-id="${order.id}">🛵 Dispatch</button>` : ""}
        ${order.status !== "Delivered" ? `<button class="btn btn-deliver" data-id="${order.id}">✅ Deliver</button>` : ""}
      </div>
    `;
    ordersListEl.appendChild(card);
  });

  document.querySelectorAll(".map-link-btn").forEach(link => {
    link.href = "https://" + "www." + "google." + "com/maps?q=" + link.getAttribute("data-coords");
  });

  document.querySelectorAll(".btn-dispatch").forEach(btn => {
    btn.onclick = (e) => updateDoc(doc(db, "orders", e.target.getAttribute("data-id")), { status: "Out for Delivery" });
  });

  document.querySelectorAll(".btn-deliver").forEach(btn => {
    btn.onclick = (e) => updateDoc(doc(db, "orders", e.target.getAttribute("data-id")), { status: "Delivered" });
  });
}

// 5. Upload Image to Cloudinary
async function uploadToCloudinary(file) {
  const cloudName = "nrexclzu";
  const uploadPreset = "goneed_preset";
  const url = "https://" + "api.cloudinary." + `com/v1_1/${cloudName}/image/upload`;

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", uploadPreset);

  const response = await fetch(url, { method: "POST", body: formData });
  if (!response.ok) throw new Error("Image upload failed");

  const data = await response.json();
  return data.secure_url;
}
// 6. Add New Shop Form
document.getElementById("add-shop-form").onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button[type='submit']");
  btn.disabled = true;
  btn.innerText = "⏳ Uploading...";

  try {
    const name = document.getElementById("new-shop-name").value.trim();
    const category = document.getElementById("new-shop-cat").value;
    const deliveryTime = document.getElementById("new-shop-time").value.trim();
    const fileInput = document.getElementById("new-shop-file");
    const rawMenu = document.getElementById("new-shop-menu").value.trim();

    const compressedPhoto = await uploadToCloudinary(fileInput.files[0]);

    const menu = rawMenu.split("\n").map((line, index) => {
      const parts = line.split("-");
      const itemName = parts[0] ? parts[0].trim() : "Item";
      const itemPrice = parts[1] ? parseInt(parts[1].trim()) : 50;
      return { id: "item_" + Date.now() + "_" + index, name: itemName, price: itemPrice };
    });

    await addDoc(collection(db, "shops"), {
      name, category, deliveryTime, image: compressedPhoto, rating: "4.5", menu
    });

    alert("✅ Shop Published Live!");
    e.target.reset();
  } catch (err) {
    alert("❌ Error: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "🚀 Save & Publish Shop";
  }
};


// 7. Manage, Edit & Delete Shops (With Cloudinary Gallery Photo Upload)
const manageShopsEl = document.getElementById("manage-shops-list");
let liveShopsMap = {};

onSnapshot(collection(db, "shops"), (snapshot) => {
  manageShopsEl.innerHTML = "";
  liveShopsMap = {};

  if (snapshot.empty) {
    manageShopsEl.innerHTML = "<p style='font-size:13px; color:#64748b;'>No shops added yet.</p>";
    return;
  }

  snapshot.forEach(docSnap => {
    const shop = { id: docSnap.id, ...docSnap.data() };
    liveShopsMap[shop.id] = shop;
    const menuCount = (shop.menu || []).length;
    const thumbImg = shop.image || "icon.png";

    const row = document.createElement("div");
    row.style = "display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:8px;";
    row.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px;">
        <img src="${thumbImg}" alt="${shop.name}" style="width:46px; height:46px; border-radius:8px; object-fit:cover; border:1px solid #cbd5e1;" />
        <div>
          <strong style="font-size:14px;">${shop.name}</strong>
          <span style="display:block; font-size:12px; color:#64748b;">${shop.category} • ${menuCount} items</span>
        </div>
      </div>
      <div style="display:flex; gap:5px;">
        <button onclick="pickShopGalleryPhoto('${shop.id}', this)" class="btn" style="background:#059669; color:#fff; padding:6px 9px; font-size:12px;">📷 Photo</button>
        <button onclick="editShopMenu('${shop.id}')" class="btn" style="background:#0284c7; color:#fff; padding:6px 9px; font-size:12px;">✏️ Edit</button>
        <button onclick="removeShop('${shop.id}')" class="btn" style="background:#ef4444; color:#fff; padding:6px 9px; font-size:12px;">🗑️</button>
      </div>
    `;
    manageShopsEl.appendChild(row);
  });
});

window.pickShopGalleryPhoto = (shopId, btnEl) => {
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";

  fileInput.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const origText = btnEl ? btnEl.innerText : "📷 Photo";
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerText = "⏳...";
    }

    try {
      const imageUrl = await uploadToCloudinary(file);
      await updateDoc(doc(db, "shops", shopId), { image: imageUrl });
      alert("✅ Shop photo uploaded to Cloudinary & live!");
    } catch (err) {
      alert("❌ Error uploading photo: " + err.message);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerText = origText;
      }
    }
  };

  fileInput.click();
};

window.editShopMenu = async (shopId) => {
  const shop = liveShopsMap[shopId];
  if (!shop) return;

  const newName = prompt("Edit Shop Name:", shop.name);
  if (!newName) return;

  const currentMenuText = (shop.menu || []).map(m => `${m.name} - ${m.price}`).join("\n");
  const updatedMenuText = prompt("Edit Menu (Item - Price):", currentMenuText);
  if (updatedMenuText === null) return;

  const updatedMenu = updatedMenuText.trim() === ""
    ? []
    : updatedMenuText.split("\n").filter(l => l.includes("-")).map((line, index) => {
        const parts = line.split("-");
        return { id: "item_" + Date.now() + "_" + index, name: parts[0].trim(), price: parseInt(parts[1].trim()) || 50, inStock: true };
      });

  await updateDoc(doc(db, "shops", shopId), { name: newName.trim(), menu: updatedMenu });
  alert("✅ Shop Updated!");
};

window.removeShop = async (shopId) => {
  if (confirm("Delete this shop?")) {
    await deleteDoc(doc(db, "shops", shopId));
  }
};

   


window.showPaymentQR = function(amount, orderId) {
  const adminUpiId = "piyushgaurav891@oksbi";
  const payeeName = "GoNeed Delivery";
  const upiUrl = `upi://pay?pa=${adminUpiId}&pn=${encodeURIComponent(payeeName)}&am=${amount}&cu=INR&tn=Order_${orderId}`;
  const qrApi = "https://" + "api.qrserver." + "com/v1/create-qr-code/?size=200x200&data=";

  document.getElementById("qrAmountText").innerText = `Amount: ₹${amount}`;
  document.getElementById("qrcode").innerHTML = `<img src="${qrApi + encodeURIComponent(upiUrl)}" alt="UPI QR" style="width:200px; height:200px;" />`;
  document.getElementById("qrModal").style.display = "flex";
};
// 8. Riders Approval & Management Logic
window.updateRiderStatus = async function(id, newStatus) {
  await updateDoc(doc(db, "riders", id), { status: newStatus });
};

window.deleteRider = async function(id) {
  if (confirm("Are you sure you want to delete this rider?")) {
    await deleteDoc(doc(db, "riders", id));
  }
};

onSnapshot(collection(db, "riders"), (snapshot) => {
  const listEl = document.getElementById("ridersList");
  if (!listEl) return;
  listEl.innerHTML = "";

  snapshot.forEach((docSnap) => {
    const r = docSnap.data();
    const isApproved = r.status === "Approved";
    const statusColor = isApproved ? "#10b981" : "#f59e0b";

    listEl.innerHTML += `
      <div style="background:#fff; padding:15px; border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; max-width:450px; box-shadow:0 1px 4px rgba(0,0,0,0.1);">
        <div>
          <strong>🛵 ${r.name}</strong> <span style="color:${statusColor}; font-size:12px; font-weight:bold;">(${r.status || "Pending"})</span><br>
          <small style="color:#555;">📞 ${r.phone}</small>
        </div>
        <div>
          ${!isApproved ? `<button onclick="updateRiderStatus('${docSnap.id}', 'Approved')" style="background:#10b981; color:#fff; border:none; padding:6px 10px; border-radius:5px; cursor:pointer; margin-right:5px;">✅ Approve</button>` : `<button onclick="updateRiderStatus('${docSnap.id}', 'Pending')" style="background:#f59e0b; color:#fff; border:none; padding:6px 10px; border-radius:5px; cursor:pointer; margin-right:5px;">⏸️ Suspend</button>`}
          <button onclick="deleteRider('${docSnap.id}')" style="background:#ef4444; color:#fff; border:none; padding:6px 10px; border-radius:5px; cursor:pointer;">🗑️ Delete</button>
        </div>
      </div>`;
  });

  if (listEl.innerHTML === "") listEl.innerHTML = "<p style='color:#666;'>No riders registered yet.</p>";
});



/// 9. Direct Groceries Management (Blinkit Style with Sub-Categories)
const addGroceryForm = document.getElementById("add-grocery-form");
const manageGroceriesEl = document.getElementById("manage-groceries-list");

if (addGroceryForm) {
  addGroceryForm.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.innerText = "⏳ Uploading...";

    try {
      const name = document.getElementById("g-item-name").value.trim();
      const subCategory = document.getElementById("g-item-subcat").value;
      const weight = document.getElementById("g-item-weight").value.trim();
      const price = parseInt(document.getElementById("g-item-price").value, 10);
      const mrp = parseInt(document.getElementById("g-item-mrp").value, 10);
      const file = document.getElementById("g-item-file").files[0];

      const imageUrl = await uploadToCloudinary(file);

      await addDoc(collection(db, "groceries"), {
        name, subCategory, weight, price, mrp, image: imageUrl,
        shopName: "GoNeed Daily Mart", deliveryTime: "20 mins", createdAt: Date.now()
      });

      alert("✅ Grocery Item Added Live!");
      e.target.reset();
    } catch (err) {
      alert("❌ Error: " + err.message);
    } finally {
      btn.disabled = false;
      btn.innerText = "🚀 Add Grocery Item";
    }
  };
}

if (manageGroceriesEl) {
  onSnapshot(collection(db, "groceries"), (snapshot) => {
    manageGroceriesEl.innerHTML = "";
    if (snapshot.empty) {
      manageGroceriesEl.innerHTML = "<p style='font-size:13px; color:#64748b;'>No direct grocery items added yet.</p>";
      return;
    }

    snapshot.forEach(docSnap => {
      const item = { id: docSnap.id, ...docSnap.data() };
      const currentSub = item.subCategory || "Atta & Dal";
      const row = document.createElement("div");
      row.style = "display:flex; justify-content:space-between; align-items:center; gap:8px; padding:10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px;";
      row.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px; flex:1;">
          <img src="${item.image}" style="width:44px; height:44px; object-fit:contain; border-radius:6px; background:#fff; border:1px solid #e2e8f0;">
          <div>
            <strong style="font-size:14px;">${item.name} (${item.weight})</strong>
            <div style="font-size:12px; color:#059669; font-weight:700;">₹${item.price} <del style="color:#94a3b8; font-weight:400;">₹${item.mrp}</del></div>
            <select onchange="updateGrocerySubCat('${item.id}', this.value)" style="margin-top:4px; font-size:11px; padding:3px 6px; border-radius:5px; border:1px solid #cbd5e1; background:#fff;">
              <option value="Atta & Dal" ${currentSub === "Atta & Dal" ? "selected" : ""}>🌾 Atta &amp; Dal</option>
              <option value="Oil & Ghee" ${currentSub === "Oil & Ghee" ? "selected" : ""}>🫗 Oil &amp; Ghee</option>
              <option value="Dairy & Bread" ${currentSub === "Dairy & Bread" ? "selected" : ""}>🥛 Dairy &amp; Bread</option>
              <option value="Snacks & Tea" ${currentSub === "Snacks & Tea" ? "selected" : ""}>☕ Snacks &amp; Tea</option>
              <option value="Daily Care" ${currentSub === "Daily Care" ? "selected" : ""}>🧼 Daily Care</option>
            </select>
          </div>
        </div>
        <button onclick="deleteGroceryItem('${item.id}')" class="btn" style="background:#ef4444; color:#fff; padding:6px 10px;">🗑️</button>
      `;
      manageGroceriesEl.appendChild(row);
    });
  });
}

window.updateGrocerySubCat = async (id, newSubCat) => {
  await updateDoc(doc(db, "groceries", id), { subCategory: newSubCat });
};

window.deleteGroceryItem = async (id) => {
  if (confirm("Delete this grocery item?")) {
    await deleteDoc(doc(db, "groceries", id));
  }
};

// 10. Manage Dish Photos & Descriptions for Zomato-Style Menu
const dpShopSelect = document.getElementById("dp-shop-select");
const dpItemSelect = document.getElementById("dp-item-select");
const dishPhotoForm = document.getElementById("dish-photo-form");

onSnapshot(collection(db, "shops"), (snapshot) => {
  if (!dpShopSelect) return;
  const prevShop = dpShopSelect.value;
  dpShopSelect.innerHTML = `<option value="">-- Select Shop --</option>`;

  snapshot.forEach((docSnap) => {
    const shop = docSnap.data();
    const opt = document.createElement("option");
    opt.value = docSnap.id;
    opt.textContent = shop.name;
    dpShopSelect.appendChild(opt);
  });

  if (prevShop && liveShopsMap[prevShop]) {
    dpShopSelect.value = prevShop;
  }
});

if (dpShopSelect && dpItemSelect) {
  dpShopSelect.addEventListener("change", () => {
    const shopId = dpShopSelect.value;
    dpItemSelect.innerHTML = `<option value="">-- Select Dish Item --</option>`;
    if (!shopId || !liveShopsMap[shopId]) return;

    const menu = liveShopsMap[shopId].menu || [];
    menu.forEach((item, idx) => {
      const opt = document.createElement("option");
      opt.value = idx;
      opt.textContent = `${item.name} (₹${item.price}) ${item.image ? "✅" : ""}`;
      dpItemSelect.appendChild(opt);
    });
  });

  dpItemSelect.addEventListener("change", () => {
    const shopId = dpShopSelect.value;
    const itemIdx = dpItemSelect.value;
    if (!shopId || itemIdx === "" || !liveShopsMap[shopId]) return;

    const item = liveShopsMap[shopId].menu[Number(itemIdx)];
    document.getElementById("dp-item-desc").value = item.desc || "";
    document.getElementById("dp-item-tag").value = item.tag || "";
  });
}

if (dishPhotoForm) {
  dishPhotoForm.onsubmit = async (e) => {
    e.preventDefault();
    const shopId = dpShopSelect.value;
    const itemIdx = dpItemSelect.value;
    if (!shopId || itemIdx === "" || !liveShopsMap[shopId]) {
      alert("Please select a shop and dish first.");
      return;
    }

    const btn = e.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.innerText = "⏳ Saving Dish Details...";

    try {
      const shop = liveShopsMap[shopId];
      const updatedMenu = [...shop.menu];
      const targetItem = { ...updatedMenu[Number(itemIdx)] };

      const desc = document.getElementById("dp-item-desc").value.trim();
      const tag = document.getElementById("dp-item-tag").value.trim();
      const fileInput = document.getElementById("dp-item-file");

      if (fileInput && fileInput.files && fileInput.files[0]) {
        targetItem.image = await uploadToCloudinary(fileInput.files[0]);
      }
      targetItem.desc = desc;
      targetItem.tag = tag;

      updatedMenu[Number(itemIdx)] = targetItem;
      await updateDoc(doc(db, "shops", shopId), { menu: updatedMenu });

      alert("✅ Dish Photo & Details Saved Live!");
      document.getElementById("dp-item-file").value = "";
    } catch (err) {
      alert("❌ Error: " + err.message);
    } finally {
      btn.disabled = false;
      btn.innerText = "💾 Save Dish Photo & Details";
    }
  };
}

// 11. Pharmacy Store Management
const addPharmacyForm = document.getElementById("add-pharmacy-form");
const managePharmacyEl = document.getElementById("manage-pharmacy-list");

if (addPharmacyForm) {
  addPharmacyForm.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.innerText = "⏳ Uploading...";

    try {
      const name = document.getElementById("p-item-name").value.trim();
      const subCategory = document.getElementById("p-item-cat").value;
      const weight = document.getElementById("p-item-weight").value.trim();
      const subtitle = document.getElementById("p-item-subtitle").value.trim();
      const price = parseInt(document.getElementById("p-item-price").value, 10);
      const mrp = parseInt(document.getElementById("p-item-mrp").value, 10);
      const file = document.getElementById("p-item-file").files[0];

      const imageUrl = await uploadToCloudinary(file);

      await addDoc(collection(db, "medicines"), {
        name, subCategory, weight, subtitle, price, mrp, image: imageUrl,
        shopName: "GoNeed Pharmacy", deliveryTime: "20 mins", createdAt: Date.now()
      });

      alert("✅ Pharmacy Item Added Live!");
      e.target.reset();
    } catch (err) {
      alert("❌ Error: " + err.message);
    } finally {
      btn.disabled = false;
      btn.innerText = "🚀 Add Pharmacy Item";
    }
  };
}

if (managePharmacyEl) {
  onSnapshot(collection(db, "medicines"), (snapshot) => {
    managePharmacyEl.innerHTML = "";
    if (snapshot.empty) {
      managePharmacyEl.innerHTML = "<p style='font-size:13px; color:#64748b;'>No pharmacy items added yet.</p>";
      return;
    }

    snapshot.forEach(docSnap => {
      const item = { id: docSnap.id, ...docSnap.data() };
      const row = document.createElement("div");
      row.style = "display:flex; justify-content:space-between; align-items:center; gap:8px; padding:10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px;";
      row.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px;">
          <img src="${item.image}" style="width:44px; height:44px; object-fit:contain; border-radius:6px; background:#fff; border:1px solid #e2e8f0;">
          <div>
            <strong style="font-size:14px;">${item.name} (${item.weight})</strong>
            <div style="font-size:11px; color:#0284c7; font-weight:700;">${item.subCategory || "First Aid"}</div>
            <div style="font-size:12px; color:#059669; font-weight:700;">₹${item.price} <del style="color:#94a3b8; font-weight:400;">₹${item.mrp}</del></div>
          </div>
        </div>
        <button onclick="deletePharmacyItem('${item.id}')" class="btn" style="background:#ef4444; color:#fff; padding:6px 10px;">🗑️</button>
      `;
      managePharmacyEl.appendChild(row);
    });
  });
}

window.deletePharmacyItem = async (id) => {
  if (confirm("Delete this pharmacy item?")) {
    await deleteDoc(doc(db, "medicines", id));
  }
};
// 12. Shop Partners Approval & Auto-Create Shop Logic
let adminLiveShops = [];
let adminPartnersMap = {};

onSnapshot(collection(db, "shops"), (snap) => {
  adminLiveShops = [];
  snap.forEach((d) => adminLiveShops.push({ id: d.id, ...d.data() }));
});

window.approveShopPartner = async function(partnerId) {
  const selectEl = document.getElementById("link-shop-" + partnerId);
  let targetShopId = selectEl ? selectEl.value : "";
  const partnerData = adminPartnersMap[partnerId] || {};

  try {
    if (!targetShopId) {
      const newShopRef = await addDoc(collection(db, "shops"), {
        name: partnerData.shopName || "New Restaurant",
        category: partnerData.category || "Food",
        deliveryTime: "20-25 mins",
        rating: "4.5",
        image: "icon.png",
        isOpen: true,
        menu: [],
        createdAt: Date.now()
      });
      targetShopId = newShopRef.id;
    }

    await updateDoc(doc(db, "partners", partnerId), {
      approved: true,
      shopId: targetShopId
    });
    alert("Restaurant approved & live on Customer App!");
  } catch (err) {
    alert("Error approving partner: " + err.message);
  }
};

window.suspendShopPartner = async function(partnerId) {
  await updateDoc(doc(db, "partners", partnerId), {
    approved: false
  });
};

window.deleteShopPartner = async function(partnerId) {
  if (confirm("Are you sure you want to delete this shop partner?")) {
    await deleteDoc(doc(db, "partners", partnerId));
  }
};

onSnapshot(collection(db, "partners"), (snapshot) => {
  const listEl = document.getElementById("shopPartnersList");
  if (!listEl) return;
  listEl.innerHTML = "";
  adminPartnersMap = {};

  snapshot.forEach((docSnap) => {
    const p = docSnap.data();
    adminPartnersMap[docSnap.id] = p;
    const isApproved = p.approved === true;
    const statusColor = isApproved ? "#10b981" : "#f59e0b";

    const shopOptions = adminLiveShops.map(s =>
      `<option value="${s.id}" ${p.shopId === s.id ? "selected" : ""}>${s.name} (${s.category})</option>`
    ).join("");

    listEl.innerHTML += `
      <div style="background:#fff; padding:15px; border-radius:8px; margin-bottom:12px; max-width:480px; box-shadow:0 1px 4px rgba(0,0,0,0.1);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <strong>🏪 ${p.shopName}</strong>
          <span style="color:${statusColor}; font-size:12px; font-weight:bold;">(${isApproved ? "Approved" : "Pending"})</span>
        </div>
        <div style="font-size:13px; color:#555; margin-bottom:8px;">
          Owner: ${p.ownerName} • 📞 ${p.phone}
        </div>
        <div style="margin-bottom:8px;">
          <select id="link-shop-${docSnap.id}" style="width:100%; padding:8px; border-radius:6px; border:1px solid #cbd5e1; font-size:13px;">
            <option value="">✨ Auto-Create New Shop (or pick existing)</option>
            ${shopOptions}
          </select>
        </div>
        <div>
          ${!isApproved
            ? `<button onclick="approveShopPartner('${docSnap.id}')" style="background:#10b981; color:#fff; border:none; padding:6px 12px; border-radius:5px; cursor:pointer; margin-right:5px;">Approve & Go Live</button>`
            : `<button onclick="suspendShopPartner('${docSnap.id}')" style="background:#f59e0b; color:#fff; border:none; padding:6px 12px; border-radius:5px; cursor:pointer; margin-right:5px;">Suspend</button>`}
          <button onclick="deleteShopPartner('${docSnap.id}')" style="background:#ef4444; color:#fff; border:none; padding:6px 12px; border-radius:5px; cursor:pointer;">Delete</button>
        </div>
      </div>`;
  });

  if (listEl.innerHTML === "") {
    listEl.innerHTML = "<p style='color:#666;'>No shop partners registered yet.</p>";
  }
});


/* Mobile Back Button Step-by-Step Navigation */
(function initAdminBackNav() {
  let adminStepActive = false;

  const origShowQr = window.showPaymentQR;
  if (typeof origShowQr === "function") {
    window.showPaymentQR = function (amount, orderId) {
      origShowQr(amount, orderId);
      adminStepActive = true;
      window.history.pushState({ aStep: "qr" }, "");
    };
  }

  window.addEventListener("scroll", () => {
    if (window.scrollY > 300 && !adminStepActive) {
      adminStepActive = true;
      window.history.pushState({ aStep: "scroll" }, "");
    }
  }, { passive: true });

  window.addEventListener("popstate", () => {
    if (!adminStepActive) return;
    adminStepActive = false;

    const qrModal = document.getElementById("qrModal");
    if (qrModal && qrModal.style.display === "flex") {
      qrModal.style.display = "none";
      return;
    }

    if (window.scrollY > 100) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
})();
