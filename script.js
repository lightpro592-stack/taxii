// ==========================================
// CONFIGURATION RP GLOBALE (Taxi Corp GTA V)
// ==========================================
const QUOTA_SEUIL = 50000;

const GRADE_PAY_SCALE = {
    "Patron": 0.70, "Co-Patron": 0.70, "DRH": 0.60, "Gérant": 0.55,
    "Chauffeur Senior": 0.45, "Chauffeur": 0.40, "Stagiaire": 0.35, "Aucun Grade": 0.00
};

// ==========================================
// BASE DE DONNÉES
// ==========================================
const GAS_URL = "https://script.google.com/macros/s/AKfycbxX9qmPRK4J0kuC6gwdk8LLI0cPXIfu2XiFRULFrVuOFCKxdVCsl_fTYsY8KvE52PnjjQ/exec";

let database = JSON.parse(localStorage.getItem('taxiData')) || {
    employes: [],
    finances: { ajustementCA: 0 },
    catalogue: [],
    partenariats: []
};

let isPatron = false;
let currentVenteIndex = null;
let factureItems = [];

// Session chauffeur connecté
let currentEmployee = null;

// Migration locale
if (!database.partenariats) database.partenariats = [];
if (!database.finances) database.finances = { ajustementCA: 0 };
if (!database.stocks) database.stocks = {};
if (database.employes.length === 0) {
    for (let i = 0; i < 25; i++) {
        database.employes.push({ id: i + 1, nom: "Aucun", grade: "Aucun Grade", primes: 0, apportClient: 0, ventes: [], password: "" });
    }
}
database.employes.forEach(emp => {
    if (!emp.ventes) emp.ventes = [];
    if (emp.password === undefined) emp.password = "";
});

// Sauvegarde locale ET sur Google Sheet
function saveData() {
    localStorage.setItem('taxiData', JSON.stringify(database));
    saveEmployesToSheet();
}

// Envoie la liste des employés sur Google Sheet
async function saveEmployesToSheet() {
    try {
        await fetch(GAS_URL, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "saveEmployes", employes: database.employes })
        });
    } catch (e) { console.error("Erreur sync employés Google Sheet", e); }
}

// Charge les employés depuis Google Sheet (au démarrage)
async function loadEmployesFromSheet() {
    try {
        const res = await fetch(GAS_URL + "?action=getEmployes");
        const employes = await res.json();
        if (Array.isArray(employes) && employes.length > 0) {
            // Fusionner : on garde les données du sheet (mots de passe, grades, ventes)
            database.employes = employes.map(emp => ({
                id: emp.id || 0,
                nom: emp.nom || "Aucun",
                grade: emp.grade || "Aucun Grade",
                password: emp.password || "",
                primes: parseFloat(emp.primes) || 0,
                apportClient: parseFloat(emp.apportClient) || 0,
                ventes: Array.isArray(emp.ventes) ? emp.ventes : []
            }));
            // Compléter jusqu'à 25 postes si besoin
            while (database.employes.length < 25) {
                const i = database.employes.length;
                database.employes.push({ id: i + 1, nom: "Aucun", grade: "Aucun Grade", primes: 0, apportClient: 0, ventes: [], password: "" });
            }
            localStorage.setItem('taxiData', JSON.stringify(database));
        }
    } catch (e) {
        console.warn("Impossible de charger depuis Google Sheet, utilisation du cache local.", e);
    }
}

// ==========================================
// INITIALISATION
// ==========================================
window.onload = async function () {
    isPatron = false;
    currentEmployee = null;
    if (!database.recettes) {
        database.recettes = JSON.parse(JSON.stringify(RECETTES_DEFAULT));
        saveData();
    }
    // Affichage immédiat depuis le cache local
    renderEmployeeTable();
    updateNBEmployes();
    updateDashboard();
    populateSelects();
    renderCatalogueFacturation();
    renderPartenariatsFacturation();
    renderFactureItems();
    renderEmployePartenariats();
    setSecurityMode(false);
    updateNavbarState();

    // Synchronisation depuis Google Sheet (logins, grades, données à jour)
    await loadEmployesFromSheet();
    renderEmployeeTable();
    updateNBEmployes();
    updateDashboard();
    populateSelects();
    updateNavbarState();
};

// ==========================================
// NAVBAR STATE
// ==========================================
function updateNavbarState() {
    const btnEmp = document.getElementById('btn-nav-employe-compte');
    if (!btnEmp) return;
    if (currentEmployee) {
        btnEmp.innerText = `🚕 ${currentEmployee.nom}`;
        btnEmp.style.borderColor = "#7fffd4";
        btnEmp.style.color = "#7fffd4";
    } else {
        btnEmp.innerText = "👤 Espace Chauffeur";
        btnEmp.style.borderColor = "rgba(127,255,212,0.5)";
        btnEmp.style.color = "rgba(127,255,212,0.8)";
    }
}

// ==========================================
// SYSTÈME DE SÉCURITÉ PATRON
// ==========================================
async function loginPatron() {
    if (isPatron) {
        isPatron = false;
        setSecurityMode(false);
        return;
    }
    const mdp = prompt("Mot de passe Patron :");
    if (mdp === null) return;

    try {
        // Hash du mot de passe avant envoi (SHA-256)
        const encoder = new TextEncoder();
        const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(mdp));
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");

        const res = await fetch(GAS_URL + "?action=checkAdminPassword&hash=" + hashHex);
        const data = await res.json();
        if (data.ok) {
            isPatron = true;
            currentEmployee = null;
            updateNavbarState();
            setSecurityMode(true);
            alert("✅ Connexion Patron réussie !");
        } else {
            alert("❌ Mot de passe incorrect.");
        }
    } catch (e) {
        alert("❌ Impossible de vérifier le mot de passe (problème réseau).");
        console.error(e);
    }
}

function setSecurityMode(adminMode) {
    const body = document.body;
    const btnNavLogin = document.getElementById('btn-nav-login');
    adminMode ? body.classList.remove('is-employee') : body.classList.add('is-employee');

    if (btnNavLogin) {
        btnNavLogin.innerText = adminMode ? "🔓 Déconnexion Patron" : "🔒 Connexion Patron";
        btnNavLogin.style.borderColor = adminMode ? "#e74c3c" : "#2ecc71";
        btnNavLogin.style.color = adminMode ? "#e74c3c" : "#2ecc71";
    }

    renderEmployeeTable();
    renderCatalogue();
    renderCatalogueFacturation();
    renderPartenariatsFacturation();
    populateBillPartenariatSelect();
    renderFactureItems();
    renderEmployePartenariats();
}

// ==========================================
// SYSTÈME COMPTE CHAUFFEUR
// ==========================================
function openEmployeeLoginModal() {
    if (currentEmployee) {
        openMyProfileModal();
        return;
    }
    document.getElementById('empLoginError').style.display = 'none';
    document.getElementById('empLoginName').value = '';
    document.getElementById('empLoginPassword').value = '';
    document.getElementById('employeeLoginModal').style.display = 'block';
}

function closeEmployeeLoginModal() {
    document.getElementById('employeeLoginModal').style.display = 'none';
}

function submitEmployeeLogin() {
    const nom = document.getElementById('empLoginName').value.trim();
    const mdp = document.getElementById('empLoginPassword').value;
    const errEl = document.getElementById('empLoginError');

    if (!nom || !mdp) {
        errEl.innerText = "Remplis tous les champs.";
        errEl.style.display = 'block';
        return;
    }

    const emp = database.employes.find(e =>
        e.nom !== "Aucun" &&
        e.nom.toLowerCase() === nom.toLowerCase() &&
        e.password === mdp
    );

    if (!emp) {
        errEl.innerText = "❌ Identifiant ou mot de passe incorrect.";
        errEl.style.display = 'block';
        return;
    }

    currentEmployee = emp;
    closeEmployeeLoginModal();
    updateNavbarState();
    openMyProfileModal();
}

function logoutEmployee() {
    currentEmployee = null;
    updateNavbarState();
    closeMyProfileModal();
}

// ==========================================
// MODAL FICHE PERSONNELLE CHAUFFEUR
// ==========================================
function openMyProfileModal() {
    if (!currentEmployee) return openEmployeeLoginModal();
    renderMyProfile();
    document.getElementById('myProfileModal').style.display = 'block';
}

function closeMyProfileModal() {
    document.getElementById('myProfileModal').style.display = 'none';
}

function renderMyProfile() {
    const emp = database.employes.find(e => e.nom === currentEmployee.nom);
    if (!emp) return;

    const payPercent = GRADE_PAY_SCALE[emp.grade] || 0;
    const salaire = (emp.apportClient * payPercent).toFixed(2);
    const hasQuota = emp.apportClient >= QUOTA_SEUIL;
    const quotaPct = Math.min(100, (emp.apportClient / QUOTA_SEUIL) * 100).toFixed(1);

    const ventesHtml = emp.ventes.length > 0
        ? emp.ventes.slice().reverse().map(v => `
            <tr>
                <td style="padding:6px 10px;border-bottom:1px solid rgba(255,255,255,0.05);">${v.date}</td>
                <td style="padding:6px 10px;border-bottom:1px solid rgba(255,255,255,0.05);">${v.produitNom}</td>
                <td style="padding:6px 10px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:center;">${v.qte}</td>
                <td style="padding:6px 10px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:right;color:var(--taxi-gold);font-weight:700;">${v.total.toFixed(2)}$</td>
            </tr>
        `).join('')
        : `<tr><td colspan="4" style="padding:12px;text-align:center;color:#666;font-style:italic;">Aucune course enregistrée.</td></tr>`;

    document.getElementById('myProfileContent').innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px;">
            <div style="background:rgba(255,215,0,0.1);border:1px solid rgba(255,215,0,0.35);border-radius:10px;padding:14px;text-align:center;">
                <div style="color:#aaa;font-size:0.7rem;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Grade</div>
                <div style="font-size:1.1rem;font-weight:700;color:var(--taxi-yellow);">${emp.grade}</div>
            </div>
            <div style="background:rgba(255,215,0,0.08);border:1px solid rgba(255,215,0,0.25);border-radius:10px;padding:14px;text-align:center;">
                <div style="color:#aaa;font-size:0.7rem;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">% de Paye</div>
                <div style="font-size:1.1rem;font-weight:700;color:var(--taxi-gold);">${(payPercent * 100).toFixed(0)}%</div>
            </div>
            <div style="background:rgba(46,204,113,0.1);border:1px solid rgba(46,204,113,0.3);border-radius:10px;padding:14px;text-align:center;">
                <div style="color:#aaa;font-size:0.7rem;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Apport Total</div>
                <div style="font-size:1.1rem;font-weight:700;color:#2ecc71;">${emp.apportClient.toFixed(2)}$</div>
            </div>
            <div style="background:rgba(127,255,212,0.08);border:1px solid rgba(127,255,212,0.25);border-radius:10px;padding:14px;text-align:center;">
                <div style="color:#aaa;font-size:0.7rem;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Salaire Estimé</div>
                <div style="font-size:1.1rem;font-weight:700;color:var(--taxi-cyan);">${salaire}$</div>
            </div>
        </div>

        <div style="margin-bottom:20px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <span style="font-size:0.8rem;color:#aaa;text-transform:uppercase;letter-spacing:1px;">Quota Hebdo</span>
                <span style="font-size:0.85rem;font-weight:700;">${hasQuota ? '✅ Atteint !' : `${emp.apportClient.toFixed(0)}$ / ${QUOTA_SEUIL.toLocaleString()}$`}</span>
            </div>
            <div style="background:rgba(255,255,255,0.08);border-radius:20px;height:10px;overflow:hidden;">
                <div style="height:100%;border-radius:20px;background:linear-gradient(90deg,var(--taxi-amber),var(--taxi-yellow));width:${quotaPct}%;transition:width 0.5s ease;"></div>
            </div>
            <div style="text-align:right;font-size:0.75rem;color:#888;margin-top:4px;">${quotaPct}%</div>
        </div>

        ${emp.primes > 0 ? `<div style="background:rgba(255,215,0,0.07);border:1px solid rgba(255,215,0,0.2);border-radius:8px;padding:10px 14px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;">
            <span style="color:#aaa;font-size:0.85rem;">🎁 Primes</span>
            <span style="color:var(--taxi-gold);font-weight:700;">${emp.primes.toFixed(2)}$</span>
        </div>` : ''}

        <div>
            <h4 style="color:var(--taxi-yellow);font-family:'Rajdhani',sans-serif;font-size:0.85rem;text-transform:uppercase;letter-spacing:1px;margin:0 0 10px;">📋 Historique des Courses</h4>
            <div style="background:rgba(0,0,0,0.2);border-radius:8px;overflow:hidden;max-height:200px;overflow-y:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
                    <thead>
                        <tr style="background:rgba(0,0,0,0.3);">
                            <th style="padding:7px 10px;text-align:left;color:var(--taxi-gold);font-size:0.7rem;text-transform:uppercase;">Date</th>
                            <th style="padding:7px 10px;text-align:left;color:var(--taxi-gold);font-size:0.7rem;text-transform:uppercase;">Trajet</th>
                            <th style="padding:7px 10px;text-align:center;color:var(--taxi-gold);font-size:0.7rem;text-transform:uppercase;">Qté</th>
                            <th style="padding:7px 10px;text-align:right;color:var(--taxi-gold);font-size:0.7rem;text-transform:uppercase;">Total</th>
                        </tr>
                    </thead>
                    <tbody>${ventesHtml}</tbody>
                </table>
            </div>
        </div>

        <div style="margin-top:18px;padding-top:16px;border-top:1px solid rgba(255,255,255,0.08);text-align:center;">
            <button onclick="logoutEmployee()" style="background:rgba(231,76,60,0.2);border:1px solid var(--rp-red);color:var(--rp-red);padding:8px 24px;border-radius:6px;cursor:pointer;font-family:'Rajdhani',sans-serif;font-weight:700;font-size:0.9rem;transition:0.2s;" onmouseover="this.style.background='rgba(231,76,60,0.4)'" onmouseout="this.style.background='rgba(231,76,60,0.2)'">🚪 Se déconnecter</button>
        </div>
    `;
}

// ==========================================
// GESTION MOT DE PASSE CHAUFFEUR (Patron)
// ==========================================
function openSetPasswordModal(index) {
    if (!isPatron) return alert("Action réservée au Patron.");
    const emp = database.employes[index];
    if (emp.nom === "Aucun") return alert("Aucun chauffeur sur ce poste.");
    document.getElementById('setPasswordEmpNom').innerText = emp.nom;
    document.getElementById('setPasswordEmpIndex').value = index;
    document.getElementById('setPasswordInput').value = emp.password || '';
    document.getElementById('setPasswordModal').style.display = 'block';
}

function closeSetPasswordModal() {
    document.getElementById('setPasswordModal').style.display = 'none';
}

function submitSetPassword() {
    const index = parseInt(document.getElementById('setPasswordEmpIndex').value);
    const mdp = document.getElementById('setPasswordInput').value.trim();
    if (!mdp) return alert("Mot de passe vide !");
    database.employes[index].password = mdp;
    saveData();
    closeSetPasswordModal();
    renderEmployeeTable();
    alert(`✅ Mot de passe défini pour ${database.employes[index].nom}`);
}

// ==========================================
// NAVIGATION
// ==========================================
function showPage(pageId) {
    document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
    document.querySelectorAll('.nav-links button').forEach(b => b.classList.remove('active'));
    const page = document.getElementById('page-' + pageId);
    if (page) page.style.display = 'block';
    const btn = document.getElementById('btn-nav-' + pageId);
    if (btn) btn.classList.add('active');
    if (pageId === 'facturation') {
        if (!isPatron && !currentEmployee) {
            document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
            document.getElementById('page-employes').style.display = 'block';
            document.querySelectorAll('.nav-links button').forEach(b => b.classList.remove('active'));
            document.getElementById('btn-nav-employes').classList.add('active');
            alert("🔒 Connecte-toi à ton compte chauffeur pour accéder à la facturation.");
            return;
        }
        autoSelectEmployeeInFacture();
    }
}

function autoSelectEmployeeInFacture() {
    const select = document.getElementById('billEmployeSelect');
    if (!select) return;
    if (currentEmployee && !isPatron) {
        select.value = currentEmployee.nom;
        select.disabled = true;
        select.style.opacity = '0.85';
        select.style.cursor = 'not-allowed';
        select.style.borderColor = 'rgba(127,255,212,0.5)';
    } else if (!isPatron && !currentEmployee) {
        select.disabled = true;
        select.style.opacity = '0.4';
        select.style.cursor = 'not-allowed';
    } else {
        select.disabled = false;
        select.style.opacity = '';
        select.style.cursor = '';
        select.style.borderColor = '';
    }
}

// ==========================================
// CATALOGUE TRAJETS
// ==========================================
function openProductModal() {
    if (!isPatron) return alert("Action réservée au Patron.");
    renderProductModalList();
    document.getElementById('productModal').style.display = "block";
}

function closeProductModal() {
    document.getElementById('productModal').style.display = "none";
    renderCatalogue();
    renderCatalogueFacturation();
}

function addProduct() {
    if (!isPatron) return;
    const nom = document.getElementById('newProductName').value.trim();
    const prix = parseFloat(document.getElementById('newProductPrice').value) || 0;
    if (!nom) return alert("Nom du trajet requis !");
    database.catalogue.push({ id: Date.now(), nom, prix });
    saveData();
    renderProductModalList();
    document.getElementById('newProductName').value = "";
    document.getElementById('newProductPrice').value = "0";
}

function deleteProduct(id) {
    if (!isPatron) return;
    if (confirm("Supprimer ce trajet ?")) {
        database.catalogue = database.catalogue.filter(p => p.id !== id);
        saveData();
        renderProductModalList();
    }
}

function renderProductModalList() {
    const el = document.getElementById('productModalList');
    if (!el) return;
    if (database.catalogue.length === 0) {
        el.innerHTML = '<p style="color:#888;text-align:center;padding:10px;">Aucun trajet configuré.</p>';
        return;
    }
    el.innerHTML = `<table style="width:100%;border-collapse:collapse;">
        <thead><tr>
            <th style="text-align:left;padding:6px 8px;border-bottom:1px solid #444;color:var(--taxi-gold);font-size:0.75rem;text-transform:uppercase;">Trajet / Service</th>
            <th style="text-align:right;padding:6px 8px;border-bottom:1px solid #444;color:var(--taxi-gold);font-size:0.75rem;text-transform:uppercase;">Prix</th>
            <th style="padding:6px;border-bottom:1px solid #444;width:40px;"></th>
        </tr></thead>
        <tbody>
            ${database.catalogue.map(p => `
                <tr>
                    <td style="padding:7px 8px;border-bottom:1px solid rgba(255,255,255,0.05);">${p.nom}</td>
                    <td style="padding:7px 8px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:right;color:var(--taxi-gold);font-weight:700;">${p.prix.toFixed(2)}$</td>
                    <td style="padding:7px 8px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:center;">
                        <button onclick="deleteProduct(${p.id})" style="background:var(--rp-red);border:none;color:white;border-radius:3px;cursor:pointer;padding:2px 8px;">✕</button>
                    </td>
                </tr>
            `).join('')}
        </tbody>
    </table>`;
}

function renderCatalogue() {
    const el = document.getElementById('catalogueList');
    if (!el) return;
    const recettes = database.recettes || [];
    if (recettes.length === 0) {
        el.innerHTML = '<p style="color:#888;font-size:0.85rem;text-align:center;">Aucun trajet configuré.</p>';
        return;
    }
    el.innerHTML = recettes.map(r => {
        const prod = database.catalogue.find(c => c.nom.toLowerCase() === r.nom.toLowerCase());
        const prix = prod ? prod.prix.toFixed(2) + '$' : '—';
        return `<div class="catalogue-item"><span class="catalogue-nom">${r.nom}</span><span class="catalogue-prix">${prix}</span></div>`;
    }).join('');
}

function renderCatalogueFacturation() {
    const el = document.getElementById('facturationCatalogueList');
    if (!el) return;
    if (database.catalogue.length === 0) {
        el.innerHTML = '<p style="color:#888;font-size:0.85rem;">Aucun trajet.</p>';
        return;
    }
    el.innerHTML = database.catalogue.map(p =>
        `<div class="catalogue-item"><span class="catalogue-nom">${p.nom}</span><span class="catalogue-prix">${p.prix.toFixed(2)}$</span></div>`
    ).join('');
}

// ==========================================
// PARTENARIATS
// ==========================================
function openPartenariatModal() {
    if (!isPatron) return alert("Action réservée au Patron.");
    renderPartenariatModalList();
    document.getElementById('partenariatModal').style.display = "block";
}

function closePartenariatModal() {
    document.getElementById('partenariatModal').style.display = "none";
    renderPartenariatsFacturation();
    populateBillPartenariatSelect();
}

function addPartenariat() {
    if (!isPatron) return;
    const nom = document.getElementById('newPartNom').value.trim();
    const pct = parseFloat(document.getElementById('newPartPct').value) || 0;
    if (!nom) return alert("Nom du partenariat requis !");
    if (pct < 0 || pct > 100) return alert("Le % doit être entre 0 et 100 !");
    database.partenariats.push({ id: Date.now(), nom, reduction: pct / 100 });
    saveData();
    renderPartenariatModalList();
    document.getElementById('newPartNom').value = "";
    document.getElementById('newPartPct').value = "0";
}

function deletePartenariat(id) {
    if (!isPatron) return;
    if (confirm("Supprimer ce partenariat ?")) {
        database.partenariats = database.partenariats.filter(p => p.id !== id);
        saveData();
        renderPartenariatModalList();
    }
}

function renderPartenariatModalList() {
    const el = document.getElementById('partenariatModalList');
    if (!el) return;
    if (database.partenariats.length === 0) {
        el.innerHTML = '<p style="color:#888;text-align:center;padding:10px;">Aucun partenariat configuré.</p>';
        return;
    }
    el.innerHTML = `<table style="width:100%;border-collapse:collapse;">
        <thead><tr>
            <th style="text-align:left;padding:6px 8px;border-bottom:1px solid #444;color:var(--taxi-gold);font-size:0.75rem;text-transform:uppercase;">Partenariat</th>
            <th style="text-align:center;padding:6px 8px;border-bottom:1px solid #444;color:var(--taxi-gold);font-size:0.75rem;text-transform:uppercase;">Réduction</th>
            <th style="padding:6px;border-bottom:1px solid #444;width:40px;"></th>
        </tr></thead>
        <tbody>
            ${database.partenariats.map(p => `
                <tr>
                    <td style="padding:7px 8px;border-bottom:1px solid rgba(255,255,255,0.05);">${p.nom}</td>
                    <td style="padding:7px 8px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:center;color:var(--taxi-cyan);font-weight:700;">${(p.reduction * 100).toFixed(0)}%</td>
                    <td style="padding:7px 8px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:center;">
                        <button onclick="deletePartenariat(${p.id})" style="background:var(--rp-red);border:none;color:white;border-radius:3px;cursor:pointer;padding:2px 8px;">✕</button>
                    </td>
                </tr>
            `).join('')}
        </tbody>
    </table>`;
}

function renderPartenariatsFacturation() {
    const el = document.getElementById('facturationPartenariatList');
    if (!el) return;
    if (database.partenariats.length === 0) {
        el.innerHTML = '<p style="color:#888;font-size:0.85rem;">Aucun partenariat.</p>';
        return;
    }
    el.innerHTML = database.partenariats.map(p =>
        `<div class="catalogue-item">
            <span class="catalogue-nom">${p.nom}</span>
            <span class="catalogue-prix" style="color:var(--taxi-cyan);">-${(p.reduction * 100).toFixed(0)}%</span>
        </div>`
    ).join('');
}

function renderEmployePartenariats() {
    const el = document.getElementById('employsPartenariatList');
    if (!el) return;
    if (database.partenariats.length === 0) {
        el.innerHTML = '<p style="color:#888;font-size:0.85rem;text-align:center;">Aucun partenariat.</p>';
        return;
    }
    el.innerHTML = database.partenariats.map(p =>
        `<div class="catalogue-item"><span class="catalogue-nom">${p.nom}</span><span class="catalogue-prix" style="color:var(--taxi-cyan);">-${(p.reduction*100).toFixed(0)}%</span></div>`
    ).join('');
}

function populateBillPartenariatSelect() {
    const s = document.getElementById('billPartenariatSelect');
    if (!s) return;
    s.innerHTML = '<option value="">— Aucun partenariat —</option>' +
        database.partenariats.map(p =>
            `<option value="${p.id}">${p.nom} (-${(p.reduction * 100).toFixed(0)}%)</option>`
        ).join('');
    calculateFactureTotal();
}

// ==========================================
// FACTURATION — PANIER MULTI-SERVICES
// ==========================================
// ==========================================
// Distance input live preview
function calculateFactureTotal() {
    const km = parseFloat(document.getElementById('billDistanceKm')?.value) || 0;
    const montantAffiche = document.getElementById('billMontantAffiche');
    const singleItemTotal = km * 1000;
    if (montantAffiche) montantAffiche.innerText = km > 0 ? singleItemTotal.toLocaleString('fr-FR') + '$' : '—';

    const sousTotalPanier = factureItems.reduce((sum, item) => sum + item.sousTotal, 0);
    const partSelect = document.getElementById('billPartenariatSelect');
    const partId = partSelect ? parseInt(partSelect.value) : null;
    const partenariat = database.partenariats.find(p => p.id === partId);
    const reduction = partenariat ? partenariat.reduction : 0;
    const totalFinal = sousTotalPanier * (1 - reduction);

    const totalEl = document.getElementById('billTotalAffiche');
    if (totalEl) totalEl.innerText = totalFinal.toFixed(2);

    const reductLabel = document.getElementById('billReductionLabel');
    if (reductLabel) {
        reductLabel.style.display = reduction > 0 ? 'block' : 'none';
        reductLabel.innerText = reduction > 0
            ? `🏷️ Réduction ${partenariat.nom} : -${(reduction * 100).toFixed(0)}% (sous-total: ${sousTotalPanier.toFixed(2)}$)`
            : '';
    }
}

function addItemToFacture() {
    const km = parseFloat(document.getElementById('billDistanceKm')?.value) || 0;
    if (km <= 0) return alert("Saisis une distance valide en km !");

    const montant = km * 1000;
    const produitNom = `Course ${km} km`;
    const sousTotal = montant;

    factureItems.push({ produitNom, km, prixUnitaire: montant, qte: 1, sousTotal });
    renderFactureItems();
    calculateFactureTotal();
    document.getElementById('billDistanceKm').value = '';
    const aff = document.getElementById('billMontantAffiche');
    if (aff) aff.innerText = '—';
}

function removeFactureItem(index) {
    factureItems.splice(index, 1);
    renderFactureItems();
    calculateFactureTotal();
}

function renderFactureItems() {
    const el = document.getElementById('factureItemsTable');
    if (!el) return;

    if (factureItems.length === 0) {
        el.innerHTML = `<tr><td colspan="4" class="panier-empty">Aucune course ajoutée — utilisez le formulaire ci-dessus.</td></tr>`;
        return;
    }

    el.innerHTML = factureItems.map((item, i) => `
        <tr>
            <td style="padding:8px 10px;">${item.produitNom}</td>
            <td style="padding:8px 10px;text-align:center;color:#aaa;">${item.km} km</td>
            <td style="padding:8px 10px;text-align:right;color:var(--taxi-gold);font-weight:700;">${item.sousTotal.toFixed(2)}$</td>
            <td style="padding:8px 10px;text-align:center;">
                <button onclick="removeFactureItem(${i})" style="background:var(--rp-red);border:none;color:white;border-radius:4px;cursor:pointer;padding:3px 10px;font-size:0.85rem;">✕</button>
            </td>
        </tr>
    `).join('');
}

function clearFacture() {
    factureItems = [];
    renderFactureItems();
    const empSel = document.getElementById('billEmployeSelect');
    if (empSel) empSel.value = "";
    const distKm = document.getElementById('billDistanceKm');
    if (distKm) distKm.value = '';
    const aff = document.getElementById('billMontantAffiche');
    if (aff) aff.innerText = '—';
    const partSel = document.getElementById('billPartenariatSelect');
    if (partSel) partSel.value = "";
    calculateFactureTotal();
}

function processFacture() {
    if (!isPatron && !currentEmployee) return alert("🔒 Tu dois te connecter à ton compte chauffeur pour valider une facture.");
    const chauffeurNom = document.getElementById('billEmployeSelect').value;
    if (!chauffeurNom) return alert("Sélectionnez un chauffeur !");
    if (factureItems.length === 0) return alert("Ajoutez au moins un trajet à la facture !");

    const partSelect = document.getElementById('billPartenariatSelect');
    const partId = partSelect ? parseInt(partSelect.value) : null;
    const partenariat = database.partenariats.find(p => p.id === partId);
    const reduction = partenariat ? partenariat.reduction : 0;
    const sousTotalPanier = factureItems.reduce((sum, item) => sum + item.sousTotal, 0);
    const totalFinal = sousTotalPanier * (1 - reduction);

    const recap = factureItems.map(i => `• ${i.produitNom} = ${i.sousTotal.toFixed(2)}$`).join('\n');
    const reductStr = reduction > 0 ? `\n🏷️ Réduction ${partenariat.nom}: -${(reduction * 100).toFixed(0)}%` : '';
    if (!confirm(`💵 Facturer (payé en RP) pour ${chauffeurNom} :\n\n${recap}${reductStr}\n\n💰 TOTAL : ${totalFinal.toFixed(2)}$\n\nConfirmer le paiement en RP ?`)) return;

    const emp = database.employes.find(e => e.nom === chauffeurNom);
    if (!emp) return;

    factureItems.forEach(item => {
        const totalItem = item.sousTotal * (1 - reduction);
        emp.ventes.push({ produitNom: item.produitNom, prix: item.prixUnitaire, qte: 1, total: totalItem, date: new Date().toLocaleDateString('fr-FR') });
        sendToGoogleSheet(chauffeurNom, item.produitNom, 1, totalItem.toFixed(2));
    });

    emp.apportClient += totalFinal;
    saveData();
    renderEmployeeTable();
    updateDashboard();
    clearFacture();
    alert(`✅ Course facturée — Payé en RP ! Total : ${totalFinal.toFixed(2)}$`);
}

// ==========================================
// MODAL COURSE (depuis tableau chauffeurs)
// ==========================================
function openVenteModal(index) {
    if (!isPatron && !currentEmployee) return alert("🔒 Tu dois te connecter à ton compte chauffeur pour enregistrer une course.");
    currentVenteIndex = index;
    const emp = database.employes[index];
    document.getElementById('venteEmpNom').innerText = `🚕 ${emp.nom}`;
    populateVenteProduitSelect();
    document.getElementById('venteModal').style.display = "block";
}

function closeVenteModal() {
    document.getElementById('venteModal').style.display = "none";
    currentVenteIndex = null;
}

function populateVenteProduitSelect() {
    const s = document.getElementById('venteProduitSelect');
    if (!s) return;
    const recettes = database.recettes || [];
    s.innerHTML = '<option value="">— Choisir un trajet —</option>' +
        recettes.map(r => {
            const prod = database.catalogue.find(c => c.nom.toLowerCase() === r.nom.toLowerCase());
            const prix = prod ? prod.prix : 0;
            return `<option value="r_${r.id}" data-prix="${prix}">${r.nom} (${prix.toFixed(2)}$)</option>`;
        }).join('');
    const prixInput = document.getElementById('ventePrix');
    prixInput.value = "0";
    if (!isPatron) {
        prixInput.readOnly = true;
        prixInput.style.opacity = '0.7';
        prixInput.style.cursor = 'not-allowed';
    } else {
        prixInput.readOnly = false;
        prixInput.style.opacity = '';
        prixInput.style.cursor = '';
    }
}

function onVenteProduitChange() {
    const s = document.getElementById('venteProduitSelect');
    const sel = s?.options[s.selectedIndex];
    const prixInput = document.getElementById('ventePrix');
    prixInput.value = (parseFloat(sel?.dataset?.prix) || 0).toFixed(2);
    if (!isPatron) {
        prixInput.readOnly = true;
        prixInput.style.opacity = '0.7';
        prixInput.style.cursor = 'not-allowed';
        prixInput.style.borderColor = 'rgba(255,215,0,0.2)';
    }
}

function submitVente() {
    const s = document.getElementById('venteProduitSelect');
    const sel = s?.options[s.selectedIndex];
    if (!sel || !sel.value) return alert("Sélectionnez un trajet !");
    const recetteId = parseInt(sel.value.replace('r_', ''));
    const recette = (database.recettes || []).find(r => r.id === recetteId);
    const produitNom = recette ? recette.nom : sel.text.split(' (')[0];
    const prix = parseFloat(document.getElementById('ventePrix').value) || 0;
    const qte = parseInt(document.getElementById('venteQuantite').value) || 1;
    const total = prix * qte;
    const emp = database.employes[currentVenteIndex];
    emp.ventes.push({ produitNom, prix, qte, total, date: new Date().toLocaleDateString('fr-FR') });
    emp.apportClient += total;
    deductStocksForSale(produitNom, qte);
    sendToGoogleSheet(emp.nom, produitNom, qte, total.toFixed(2));
    saveData(); renderEmployeeTable(); updateDashboard(); closeVenteModal();
    alert(`✅ ${qte}x ${produitNom} = ${total.toFixed(2)}$ enregistré !`);
}

// ==========================================
// GESTION CHAUFFEURS
// ==========================================
function openRecruitModal() {
    if (!isPatron) return alert("Action réservée au Patron.");
    document.getElementById('recruitModal').style.display = "block";
}
function closeRecruitModal() { document.getElementById('recruitModal').style.display = "none"; }

function submitRecruitment() {
    const name = document.getElementById('newEmpName').value.trim();
    const grade = document.getElementById('newEmpGrade').value;
    const password = document.getElementById('newEmpPassword').value.trim();
    if (!name || name === "Aucun") return alert("Nom invalide !");
    if (!password) return alert("Mot de passe requis pour le compte chauffeur !");
    const idx = database.employes.findIndex(e => e.nom === "Aucun");
    if (idx !== -1) {
        database.employes[idx] = { id: database.employes[idx].id, nom: name, grade, primes: 0, apportClient: 0, ventes: [], password };
        saveData(); renderEmployeeTable(); updateNBEmployes(); populateSelects(); closeRecruitModal();
        document.getElementById('newEmpName').value = "";
        document.getElementById('newEmpPassword').value = "";
    } else alert("La compagnie est complète (25/25).");
}

function fireEmployee(index) {
    if (!isPatron) return alert("Action réservée au Patron.");
    if (confirm(`Licencier ${database.employes[index].nom} ?`)) {
        database.employes[index] = { id: index + 1, nom: "Aucun", grade: "Aucun Grade", primes: 0, apportClient: 0, ventes: [], password: "" };
        saveData(); renderEmployeeTable(); updateNBEmployes(); updateDashboard(); populateSelects();
    }
}

function renderEmployeeTable() {
    const tbody = document.getElementById('employeeTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';
    database.employes.forEach((emp, index) => {
        const isActive = emp.nom !== "Aucun";
        const payPercent = GRADE_PAY_SCALE[emp.grade] || 0;
        const salaireAmt = emp.apportClient * payPercent;
        const hasReachedQuota = emp.apportClient >= QUOTA_SEUIL;
        const disabledAttr = isPatron ? "" : "disabled";
        const hasPassword = emp.password && emp.password.length > 0;

        const tr = document.createElement('tr');
        tr.className = isActive ? 'row-active' : 'row-inactive';
        tr.innerHTML = `
            <td>
                <select ${disabledAttr} onchange="handleUIUpdate(${index}, 'grade', this.value)">
                    ${Object.keys(GRADE_PAY_SCALE).map(g => `<option value="${g}" ${g === emp.grade ? 'selected' : ''}>${g}</option>`).join('')}
                </select>
            </td>
            <td>
                <div style="display:flex;align-items:center;gap:6px;">
                    <input type="text" ${disabledAttr} value="${emp.nom}" onchange="handleUIUpdate(${index}, 'nom', this.value)">
                    ${(isActive && isPatron) ? `<button onclick="fireEmployee(${index})" style="background:none;border:none;cursor:pointer;font-size:1rem;" title="Licencier">❌</button>` : ''}
                </div>
            </td>
            <td>${(payPercent * 100).toFixed(0)}%</td>
            <td>${salaireAmt.toFixed(2)}$</td>
            <td>
                <div style="display:flex;align-items:center;gap:6px;">
                    ${isActive && emp.ventes.length > 0 ? `<button onclick="openVentesDetailModal(${index})" style="background:rgba(255,215,0,0.15);border:1px solid rgba(255,215,0,0.4);color:var(--taxi-yellow);border-radius:4px;cursor:pointer;padding:3px 10px;font-size:0.75rem;white-space:nowrap;font-family:'Rajdhani',sans-serif;font-weight:700;">📊 ${emp.ventes.length} course${emp.ventes.length > 1 ? 's' : ''}</button>` : isActive ? '<span style="color:#555;font-size:0.8rem;">—</span>' : ''}
                </div>
            </td>
            <td class="quota-cell">${isActive ? (hasReachedQuota ? '✅ Fait' : '⏳ En cours') : '—'}</td>
            <td><input type="number" ${disabledAttr} value="${emp.primes}" onchange="handleUIUpdate(${index}, 'primes', this.value)"></td>
            <td><strong>${emp.apportClient.toFixed(2)}$</strong></td>
            <td style="text-align:center;">
                ${isActive && isPatron ? `<button onclick="openSetPasswordModal(${index})" style="background:${hasPassword ? 'rgba(127,255,212,0.15)' : 'rgba(255,100,100,0.15)'};border:1px solid ${hasPassword ? 'var(--taxi-cyan)' : '#e74c3c'};color:${hasPassword ? 'var(--taxi-cyan)' : '#e74c3c'};border-radius:4px;cursor:pointer;padding:3px 8px;font-size:0.75rem;white-space:nowrap;" title="${hasPassword ? 'Modifier le mot de passe' : 'Définir un mot de passe'}">${hasPassword ? '🔑 MDP' : '⚠️ MDP'}</button>` : isActive ? `<span style="font-size:0.75rem;color:${hasPassword ? 'var(--taxi-cyan)' : '#666'};">${hasPassword ? '🔑' : '—'}</span>` : '—'}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function handleUIUpdate(index, field, value) {
    if (!isPatron) return;
    const emp = database.employes[index];
    emp[field] = (field === 'primes') ? (parseFloat(value) || 0) : value;
    saveData(); renderEmployeeTable(); updateDashboard();
}

// ==========================================
// MODAL DÉTAIL COURSES CHAUFFEUR
// ==========================================
function openVentesDetailModal(index) {
    const emp = database.employes[index];
    document.getElementById('ventesDetailNom').innerText = emp.nom;

    const agregat = {};
    (emp.ventes || []).forEach(v => {
        if (!agregat[v.produitNom]) agregat[v.produitNom] = { qte: 0, total: 0 };
        agregat[v.produitNom].qte += v.qte;
        agregat[v.produitNom].total += v.total;
    });

    const rows = Object.entries(agregat);
    const totalGlobal = rows.reduce((s, [, d]) => s + d.total, 0);

    const el = document.getElementById('ventesDetailContent');
    el.innerHTML = rows.length === 0
        ? '<p style="text-align:center;color:#666;font-style:italic;padding:20px;">Aucune course.</p>'
        : `
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
            ${rows.map(([nom, data]) => `
                <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(255,255,255,0.04);border-radius:8px;border-left:3px solid var(--taxi-amber);">
                    <span style="font-size:1.1rem;">🗺️</span>
                    <span style="flex:1;font-weight:600;font-size:0.95rem;">${nom}</span>
                    <span style="background:rgba(255,215,0,0.2);color:var(--taxi-cyan);font-weight:700;font-family:'Rajdhani',sans-serif;padding:2px 10px;border-radius:20px;font-size:0.9rem;">x${data.qte}</span>
                    <span style="color:var(--taxi-gold);font-weight:700;font-family:'Rajdhani',sans-serif;min-width:80px;text-align:right;">${data.total.toFixed(2)}$</span>
                </div>
            `).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;background:rgba(255,215,0,0.07);border:1px solid rgba(255,215,0,0.25);border-radius:8px;">
            <span style="font-weight:700;text-transform:uppercase;letter-spacing:1px;font-size:0.8rem;color:#aaa;">Total général</span>
            <span style="color:var(--taxi-gold);font-weight:700;font-family:'Rajdhani',sans-serif;font-size:1.2rem;">${totalGlobal.toFixed(2)}$</span>
        </div>`;

    document.getElementById('ventesDetailModal').style.display = 'block';
}

function closeVentesDetailModal() {
    document.getElementById('ventesDetailModal').style.display = 'none';
}

// ==========================================
// GESTION AJOUT MANUEL (PNJ)
// ==========================================
function addPNJToChauffeur() { if (!isPatron) return; modifyPNJ(1); }
function removePNJFromChauffeur() { if (!isPatron) return; modifyPNJ(-1); }

function modifyPNJ(sign) {
    const chauffeurNom = document.getElementById('pnjChauffeurSelect').value;
    const montant = (parseFloat(document.getElementById('pnjCount').value) || 0) * sign;
    const emp = database.employes.find(e => e.nom === chauffeurNom);
    if (emp) { emp.apportClient += montant; saveData(); renderEmployeeTable(); updateDashboard(); }
}

// ==========================================
// DASHBOARD
// ==========================================
function updateDashboard() {
    const caReel = database.employes.reduce((sum, emp) => sum + emp.apportClient, 0);
    const caTotal = caReel + (database.finances.ajustementCA || 0);
    const masseSalariale = database.employes.reduce((sum, emp) =>
        sum + (emp.apportClient * (GRADE_PAY_SCALE[emp.grade] || 0)), 0);
    const totalPrimes = database.employes.reduce((sum, emp) => sum + (parseFloat(emp.primes) || 0), 0);
    const beneficeNet = caTotal - masseSalariale - totalPrimes;

    const els = { 'totalCA': caTotal, 'totalMasseSalariale': masseSalariale, 'totalPrimes': totalPrimes, 'beneficeNet': beneficeNet };
    for (const [id, value] of Object.entries(els)) {
        const el = document.getElementById(id);
        if (el) el.innerText = value.toFixed(2);
    }
}

function updateCAManuellement() {
    if (!isPatron) return;
    const val = prompt("Montant total du CA souhaité :");
    if (val !== null) {
        const caReel = database.employes.reduce((sum, emp) => sum + emp.apportClient, 0);
        database.finances.ajustementCA = parseFloat(val) - caReel;
        saveData(); updateDashboard();
    }
}

function resetAjustementCA() {
    if (!isPatron) return;
    database.finances.ajustementCA = 0;
    saveData(); updateDashboard();
}

// ==========================================
// GOOGLE SHEET
// ==========================================
async function sendToGoogleSheet(chauffeur, produit, qte, somme) {
    try {
        await fetch(GAS_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "log", chauffeur, produit, qte, somme }) });
    } catch (e) { console.error("Erreur Google Sheet", e); }
}

// ==========================================
// UTILITAIRES
// ==========================================
function resetGlobalData() {
    if (!isPatron) return alert("Action réservée au Patron.");
    if (confirm("🚨 RESET SEMAINE ? Toutes les courses et apports seront remis à zéro.")) {
        database.employes.forEach(emp => { emp.primes = 0; emp.apportClient = 0; emp.ventes = []; });
        database.finances.ajustementCA = 0;
        saveData(); renderEmployeeTable(); updateDashboard(); renderStocksPage();
    }
}

function populateSelects() {
    const actifs = database.employes.filter(e => e.nom !== "Aucun");
    ['billEmployeSelect', 'pnjChauffeurSelect'].forEach(id => {
        const s = document.getElementById(id);
        if (!s) return;
        s.innerHTML = '<option value="">Sélectionner...</option>' +
            actifs.map(e => `<option value="${e.nom}">${e.nom}</option>`).join('');
    });
    populateBillPartenariatSelect();
    if (currentEmployee) autoSelectEmployeeInFacture();
}

function updateNBEmployes() {
    const count = database.employes.filter(e => e.nom !== "Aucun").length;
    const el = document.getElementById('nbEmployes');
    if (el) el.innerText = count;
}

// ==========================================
// TRAJETS PAR DÉFAUT
// ==========================================
const RECETTES_DEFAULT = [
    {
        id: 1, nom: "Course Centre-Ville",
        ingredients: [
            { nom: "Carburant", qte: 1 },
            { nom: "Péage", qte: 0 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 2, nom: "Course Aéroport",
        ingredients: [
            { nom: "Carburant", qte: 3 },
            { nom: "Péage", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 3, nom: "Course Port",
        ingredients: [
            { nom: "Carburant", qte: 2 },
            { nom: "Péage", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 4, nom: "Course Nuit",
        ingredients: [
            { nom: "Carburant", qte: 2 },
            { nom: "Majoration nuit", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 5, nom: "Navette VIP",
        ingredients: [
            { nom: "Carburant", qte: 2 },
            { nom: "Véhicule premium", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 6, nom: "Navette Longue Distance",
        ingredients: [
            { nom: "Carburant", qte: 5 },
            { nom: "Péage", qte: 2 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 7, nom: "Course Hôpital",
        ingredients: [
            { nom: "Carburant", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 8, nom: "Course Hôtel de Ville",
        ingredients: [
            { nom: "Carburant", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 9, nom: "Course Sandy Shores",
        ingredients: [
            { nom: "Carburant", qte: 3 },
            { nom: "Péage", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    },
    {
        id: 10, nom: "Transfert Prison",
        ingredients: [
            { nom: "Carburant", qte: 2 },
            { nom: "Escorte sécurité", qte: 1 },
            { nom: "Chauffeur", qte: 1 }
        ]
    }
];

// Migration trajets dans la base
if (!database.recettes) {
    database.recettes = JSON.parse(JSON.stringify(RECETTES_DEFAULT));
    saveData();
}

// ==========================================
// PAGE STOCKS
// ==========================================
function getStockKey(nom) {
    return nom.trim().toLowerCase();
}

function ensureStocksExist() {
    (database.recettes || []).forEach(r => {
        r.ingredients.forEach(ing => {
            const key = getStockKey(ing.nom);
            if (database.stocks[key] === undefined) database.stocks[key] = 0;
        });
    });
}

function renderStocksPage() {
    ensureStocksExist();
    renderStocksIngredients();
    renderStocksVentes();
}

function renderStocksIngredients() {
    const el = document.getElementById('stocksIngredientsList');
    if (!el) return;

    const ingrMap = {};
    (database.recettes || []).forEach(r => {
        r.ingredients.forEach(ing => {
            const key = getStockKey(ing.nom);
            if (!ingrMap[key]) ingrMap[key] = ing.nom;
        });
    });

    const keys = Object.keys(ingrMap).sort((a, b) => ingrMap[a].localeCompare(ingrMap[b]));
    if (keys.length === 0) {
        el.innerHTML = '<p style="color:#666;font-style:italic;font-size:0.85rem;padding:10px;">Aucun équipement trouvé. Créez des trajets d\'abord.</p>';
        return;
    }

    let alertCount = 0;
    el.innerHTML = keys.map(key => {
        const qte = database.stocks[key] || 0;
        const nomAffiche = ingrMap[key];
        const isLow = qte <= 3;
        const isEmpty = qte === 0;
        if (isLow) alertCount++;

        const statusClass = isEmpty ? 'stock-empty' : isLow ? 'stock-low' : 'stock-ok';
        const statusDot = isEmpty ? '🔴' : isLow ? '🟡' : '🟢';

        return `
        <div class="stock-row ${statusClass}">
            <span class="stock-dot">${statusDot}</span>
            <span class="stock-ingr-nom">${nomAffiche}</span>
            <div class="stock-controls">
                ${isPatron ? `<button onclick="changeStock('${key}', -1)" class="stock-btn stock-btn-minus">−</button>` : ''}
                <span class="stock-qte">${qte}</span>
                ${isPatron ? `<button onclick="changeStock('${key}', 1)" class="stock-btn stock-btn-plus">+</button>` : ''}
                ${isPatron ? `<input type="number" min="0" value="${qte}" class="stock-input" onchange="setStock('${key}', this.value)" title="Modifier manuellement">` : ''}
            </div>
        </div>`;
    }).join('');

    const badge = document.getElementById('stocksAlertBadge');
    if (badge) {
        badge.textContent = alertCount > 0 ? `⚠️ ${alertCount} stock${alertCount > 1 ? 's' : ''} bas` : '';
        badge.style.color = alertCount > 0 ? 'var(--taxi-gold)' : '';
    }
}

function renderStocksVentes() {
    const el = document.getElementById('stocksVentesList');
    if (!el) return;

    if (!database.recettes || database.recettes.length === 0) {
        el.innerHTML = '<p style="color:#666;font-style:italic;font-size:0.85rem;padding:10px;">Aucun trajet.</p>';
        return;
    }

    const ventesParRecette = {};
    (database.employes || []).forEach(emp => {
        (emp.ventes || []).forEach(v => {
            const key = v.produitNom.trim().toLowerCase();
            ventesParRecette[key] = (ventesParRecette[key] || 0) + (v.qte || 1);
        });
    });

    const recettes = [...(database.recettes || [])].sort((a, b) => {
        const ka = a.nom.trim().toLowerCase();
        const kb = b.nom.trim().toLowerCase();
        return (ventesParRecette[kb] || 0) - (ventesParRecette[ka] || 0);
    });

    el.innerHTML = recettes.map((r, i) => {
        const key = r.nom.trim().toLowerCase();
        const nb = ventesParRecette[key] || 0;
        const EMOJIS_LIST = ["🚕","🗺️","🛣️","🏙️","✈️","🌙","⭐","🏨","🏥","🔒","🚐"];
        const emoji = EMOJIS_LIST[i % EMOJIS_LIST.length];
        const barW = nb > 0 ? Math.min(100, Math.round((nb / Math.max(...Object.values(ventesParRecette), 1)) * 100)) : 0;

        return `
        <div class="stock-vente-row">
            <span class="stock-vente-emoji">${emoji}</span>
            <div class="stock-vente-info">
                <div class="stock-vente-nom">${r.nom}</div>
                <div class="stock-vente-bar-wrap">
                    <div class="stock-vente-bar" style="width:${barW}%"></div>
                </div>
            </div>
            <span class="stock-vente-count">${nb} <span style="color:#888;font-size:0.75rem;font-weight:400;">course${nb !== 1 ? 's' : ''}</span></span>
        </div>`;
    }).join('');
}

function changeStock(key, delta) {
    if (!isPatron) return;
    if (!database.stocks) database.stocks = {};
    database.stocks[key] = Math.max(0, (database.stocks[key] || 0) + delta);
    saveData();
    renderStocksIngredients();
}

function setStock(key, value) {
    if (!isPatron) return;
    if (!database.stocks) database.stocks = {};
    database.stocks[key] = Math.max(0, parseInt(value) || 0);
    saveData();
    renderStocksIngredients();
}

function resetAllStocks() {
    if (!isPatron) return;
    if (!confirm("Réapprovisionner tous les stocks à 50 unités ?")) return;
    ensureStocksExist();
    Object.keys(database.stocks).forEach(k => { database.stocks[k] = 50; });
    saveData();
    renderStocksPage();
}

function deductStocksForSale(produitNom, qte) {
    const recette = (database.recettes || []).find(r => r.nom.toLowerCase() === produitNom.toLowerCase());
    if (!recette) return;
    if (!database.stocks) database.stocks = {};
    recette.ingredients.forEach(ing => {
        const key = getStockKey(ing.nom);
        const consume = (ing.qte || 1) * qte;
        database.stocks[key] = Math.max(0, (database.stocks[key] || 0) - consume);
    });
}

// ==========================================
// PAGE TRAJETS — AFFICHAGE
// ==========================================
function renderRecettesPage() {
    const el = document.getElementById('recettesGrid');
    if (!el) return;

    const EMOJIS = {
        "Course Centre-Ville": "🏙️", "Course Aéroport": "✈️", "Course Port": "⚓",
        "Course Nuit": "🌙", "Navette VIP": "⭐", "Navette Longue Distance": "🛣️",
        "Course Hôpital": "🏥", "Course Hôtel de Ville": "🏛️", "Course Sandy Shores": "🌵", "Transfert Prison": "🔒"
    };
    const COLORS = [
        "rgba(255,215,0,0.08)", "rgba(255,170,0,0.08)", "rgba(127,255,212,0.06)",
        "rgba(255,215,0,0.06)", "rgba(46,204,113,0.08)", "rgba(231,76,60,0.06)",
        "rgba(52,152,219,0.08)", "rgba(230,126,34,0.07)", "rgba(155,89,182,0.07)", "rgba(26,188,156,0.07)"
    ];
    const BORDER_COLORS = [
        "rgba(255,215,0,0.3)", "rgba(255,170,0,0.3)", "rgba(127,255,212,0.25)",
        "rgba(255,215,0,0.2)", "rgba(46,204,113,0.25)", "rgba(231,76,60,0.2)",
        "rgba(52,152,219,0.25)", "rgba(230,126,34,0.25)", "rgba(155,89,182,0.25)", "rgba(26,188,156,0.25)"
    ];

    const getPrix = (nom) => {
        const p = database.catalogue.find(c => c.nom.toLowerCase() === nom.toLowerCase());
        return p ? `<span style="color:var(--taxi-gold);font-weight:700;font-size:0.9rem;">${p.prix.toFixed(2)}$</span>` : '';
    };

    el.innerHTML = database.recettes.map((recette, i) => {
        const emoji = EMOJIS[recette.nom] || "🚕";
        const bg = COLORS[i % COLORS.length];
        const border = BORDER_COLORS[i % BORDER_COLORS.length];
        const prixHtml = getPrix(recette.nom);
        const ingrHtml = recette.ingredients.map(ing =>
            `<div class="recette-ingr">
                <span class="recette-ingr-qte">x${ing.qte}</span>
                <span class="recette-ingr-nom">${ing.nom}</span>
            </div>`
        ).join('');

        const editBtn = isPatron
            ? `<div style="display:flex;gap:6px;">
                <button onclick="openEditRecetteModal(${recette.id})" class="recette-edit-btn">✏️ Modifier</button>
                <button onclick="deleteRecette(${recette.id})" class="recette-delete-btn">🗑️</button>
               </div>`
            : '';

        return `
        <div class="recette-card" style="background:${bg};border-color:${border};">
            <div class="recette-card-header">
                <span class="recette-emoji">${emoji}</span>
                <div>
                    <div class="recette-nom">${recette.nom}</div>
                    ${prixHtml}
                </div>
                ${editBtn}
            </div>
            <div class="recette-ingrs-label">Options / Équipements :</div>
            <div class="recette-ingrs">${ingrHtml}</div>
        </div>`;
    }).join('');
}

// ==========================================
// MODAL ÉDITION TRAJET (Patron)
// ==========================================
let editRecetteId = null;

function openEditRecetteModal(id) {
    if (!isPatron) return alert("Action réservée au Patron.");
    editRecetteId = id;
    const recette = database.recettes.find(r => r.id === id);
    if (!recette) return;
    document.getElementById('editRecetteNom').innerText = recette.nom;
    renderEditRecetteIngrs(recette);

    const prod = database.catalogue.find(c => c.nom.toLowerCase() === recette.nom.toLowerCase());
    const prixInput = document.getElementById('editRecettePrix');
    if (prixInput) prixInput.value = prod ? prod.prix : 0;

    document.getElementById('editRecetteModal').style.display = 'block';
}

function closeEditRecetteModal() {
    document.getElementById('editRecetteModal').style.display = 'none';
    editRecetteId = null;
    renderRecettesPage();
}

function deleteRecette(id) {
    if (!isPatron) return;
    const recette = database.recettes.find(r => r.id === id);
    if (!recette) return;
    if (!confirm(`Supprimer le trajet "${recette.nom}" ? Cette action est irréversible.`)) return;
    database.recettes = database.recettes.filter(r => r.id !== id);
    database.catalogue = database.catalogue.filter(c => c.nom.toLowerCase() !== recette.nom.toLowerCase());
    saveData();
    renderRecettesPage();
    renderCatalogue();
    renderCatalogueFacturation();
    populateBillProduitSelect();
    populateVenteProduitSelect();
}

function renderEditRecetteIngrs(recette) {
    const el = document.getElementById('editRecetteIngrs');
    if (!el) return;
    el.innerHTML = recette.ingredients.map((ing, i) => `
        <div class="edit-ingr-row" id="edit-ingr-${i}">
            <input type="number" value="${ing.qte}" min="1" style="width:55px;padding:6px;background:rgba(255,255,255,0.07);color:white;border:1px solid rgba(255,215,0,0.35);border-radius:5px;" onchange="updateIngr(${i}, 'qte', this.value)">
            <input type="text" value="${ing.nom}" style="flex:1;padding:6px;background:rgba(255,255,255,0.07);color:white;border:1px solid rgba(255,215,0,0.35);border-radius:5px;" onchange="updateIngr(${i}, 'nom', this.value)">
            <button onclick="removeIngr(${i})" style="background:var(--rp-red);border:none;color:white;border-radius:4px;cursor:pointer;padding:4px 10px;">✕</button>
        </div>
    `).join('');
}

function updateIngr(index, field, value) {
    const recette = database.recettes.find(r => r.id === editRecetteId);
    if (!recette) return;
    recette.ingredients[index][field] = field === 'qte' ? (parseInt(value) || 1) : value;
}

function removeIngr(index) {
    const recette = database.recettes.find(r => r.id === editRecetteId);
    if (!recette) return;
    recette.ingredients.splice(index, 1);
    renderEditRecetteIngrs(recette);
}

function addIngr() {
    const nom = document.getElementById('newIngrNom').value.trim();
    const qte = parseInt(document.getElementById('newIngrQte').value) || 1;
    if (!nom) return alert("Nom de l'option requis !");
    const recette = database.recettes.find(r => r.id === editRecetteId);
    if (!recette) return;
    recette.ingredients.push({ nom, qte });
    renderEditRecetteIngrs(recette);
    document.getElementById('newIngrNom').value = '';
    document.getElementById('newIngrQte').value = '1';
}

function saveEditRecette() {
    const prixInput = document.getElementById('editRecettePrix');
    const prix = parseFloat(prixInput?.value) || 0;

    const recette = database.recettes.find(r => r.id === editRecetteId);
    if (recette) {
        let prod = database.catalogue.find(c => c.nom.toLowerCase() === recette.nom.toLowerCase());
        if (prod) {
            prod.prix = prix;
        } else {
            database.catalogue.push({ id: Date.now(), nom: recette.nom, prix });
        }
    }

    saveData();
    document.getElementById('editRecetteModal').style.display = 'none';
    editRecetteId = null;

    renderRecettesPage();
    renderCatalogue();
    renderCatalogueFacturation();
    populateBillProduitSelect();
    populateVenteProduitSelect();

    alert("✅ Trajet et prix mis à jour !");
}

// ==========================================
// MODAL GESTION PRIX CATALOGUE (Patron)
// ==========================================
function openPrixCatalogueModal() {
    if (!isPatron) return alert("Action réservée au Patron.");
    renderPrixCatalogueModal();
    document.getElementById('prixCatalogueModal').style.display = 'block';
}

function closePrixCatalogueModal() {
    document.getElementById('prixCatalogueModal').style.display = 'none';
    renderCatalogue();
    renderCatalogueFacturation();
    populateBillProduitSelect();
}

function renderPrixCatalogueModal() {
    const el = document.getElementById('prixCatalogueList');
    if (!el) return;
    if (database.catalogue.length === 0) {
        el.innerHTML = '<p style="color:#888;text-align:center;padding:20px;">Aucun trajet dans le catalogue.</p>';
        return;
    }
    el.innerHTML = database.catalogue.map(p => `
        <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
            <span style="flex:1;font-weight:600;">${p.nom}</span>
            <input type="number" value="${p.prix}" step="0.01" min="0"
                style="width:100px;padding:6px 8px;background:rgba(255,255,255,0.07);color:var(--taxi-gold);border:1px solid rgba(255,215,0,0.3);border-radius:5px;font-family:'Rajdhani',sans-serif;font-size:0.95rem;font-weight:700;text-align:right;"
                onchange="updateCataloguePrix(${p.id}, this.value)">
            <span style="color:#aaa;font-size:0.85rem;">$</span>
        </div>
    `).join('');
}

function updateCataloguePrix(id, value) {
    const prod = database.catalogue.find(p => p.id === id);
    if (prod) prod.prix = parseFloat(value) || 0;
    saveData();
}

// ==========================================
// MODAL NOUVEAU TRAJET (Patron)
// ==========================================
let newRecetteIngrs = [];

function openAddRecetteModal() {
    if (!isPatron) return alert("Action réservée au Patron.");
    newRecetteIngrs = [];
    document.getElementById('newRecetteNom').value = '';
    document.getElementById('newRecettePrix').value = '0';
    document.getElementById('newRecetteIngrNom').value = '';
    document.getElementById('newRecetteIngrQte').value = '1';
    document.getElementById('newRecetteIngrsError').style.display = 'none';
    renderNewRecetteIngrs();
    document.getElementById('addRecetteModal').style.display = 'block';
}

function closeAddRecetteModal() {
    document.getElementById('addRecetteModal').style.display = 'none';
    newRecetteIngrs = [];
}

function renderNewRecetteIngrs() {
    const el = document.getElementById('newRecetteIngrs');
    if (!el) return;
    if (newRecetteIngrs.length === 0) {
        el.innerHTML = '<p style="color:#666;font-size:0.82rem;font-style:italic;padding:4px 0;">Aucune option ajoutée pour l\'instant.</p>';
        return;
    }
    el.innerHTML = newRecetteIngrs.map((ing, i) => `
        <div style="display:flex;gap:8px;align-items:center;background:rgba(255,255,255,0.04);border:1px solid rgba(255,215,0,0.2);border-radius:6px;padding:7px 10px;">
            <input type="number" value="${ing.qte}" min="1"
                style="width:55px;padding:5px;background:rgba(255,255,255,0.07);color:white;border:1px solid rgba(255,215,0,0.35);border-radius:5px;font-family:'Rajdhani',sans-serif;"
                onchange="updateNewRecetteIngr(${i}, 'qte', this.value)">
            <input type="text" value="${ing.nom}"
                style="flex:1;padding:5px;background:rgba(255,255,255,0.07);color:white;border:1px solid rgba(255,215,0,0.35);border-radius:5px;font-family:'Rajdhani',sans-serif;"
                onchange="updateNewRecetteIngr(${i}, 'nom', this.value)">
            <button onclick="removeNewRecetteIngr(${i})"
                style="background:var(--rp-red);border:none;color:white;border-radius:4px;cursor:pointer;padding:4px 10px;font-size:0.85rem;">✕</button>
        </div>
    `).join('');
}

function addNewRecetteIngr() {
    const nom = document.getElementById('newRecetteIngrNom').value.trim();
    const qte = parseInt(document.getElementById('newRecetteIngrQte').value) || 1;
    if (!nom) { document.getElementById('newRecetteIngrNom').focus(); return; }
    newRecetteIngrs.push({ nom, qte });
    renderNewRecetteIngrs();
    document.getElementById('newRecetteIngrNom').value = '';
    document.getElementById('newRecetteIngrQte').value = '1';
    document.getElementById('newRecetteIngrNom').focus();
    document.getElementById('newRecetteIngrsError').style.display = 'none';
}

function updateNewRecetteIngr(index, field, value) {
    if (!newRecetteIngrs[index]) return;
    newRecetteIngrs[index][field] = field === 'qte' ? (parseInt(value) || 1) : value;
}

function removeNewRecetteIngr(index) {
    newRecetteIngrs.splice(index, 1);
    renderNewRecetteIngrs();
}

function submitAddRecette() {
    const nom = document.getElementById('newRecetteNom').value.trim();
    const prix = parseFloat(document.getElementById('newRecettePrix').value) || 0;

    if (!nom) {
        document.getElementById('newRecetteNom').focus();
        return alert("⚠️ Le nom du trajet est requis !");
    }
    if (newRecetteIngrs.length === 0) {
        document.getElementById('newRecetteIngrsError').style.display = 'block';
        return;
    }

    const existe = database.recettes.find(r => r.nom.toLowerCase() === nom.toLowerCase());
    if (existe) return alert(`⚠️ Un trajet "${nom}" existe déjà !`);

    const newId = Math.max(0, ...database.recettes.map(r => r.id)) + 1;
    database.recettes.push({ id: newId, nom, ingredients: [...newRecetteIngrs] });

    const prodExistant = database.catalogue.find(c => c.nom.toLowerCase() === nom.toLowerCase());
    if (prodExistant) {
        prodExistant.prix = prix;
    } else {
        database.catalogue.push({ id: Date.now(), nom, prix });
    }

    saveData();
    closeAddRecetteModal();

    renderRecettesPage();
    renderCatalogue();
    renderCatalogueFacturation();
    populateBillProduitSelect();
    populateVenteProduitSelect();

    alert(`✅ Trajet "${nom}" créé avec succès !`);
}

// ==========================================
// RACCOURCI STOCKS → NOUVEAU TRAJET
// ==========================================
function openAddRecetteModalFromStocks() {
    if (!isPatron) return alert("Action réservée au Patron.");
    openAddRecetteModal();
}

// ==========================================
// HELPERS COMPO
// ==========================================
function isCompo(produit) {
    return !(database.recettes || []).some(r => r.nom.toLowerCase() === produit.nom.toLowerCase());
}

function refreshAfterCompoChange() {
    renderCatalogue();
    renderCatalogueFacturation();
    populateBillProduitSelect();
    populateVenteProduitSelect();
}

// ==========================================
// MODAL GESTION COMPOS
// ==========================================
function openAddCompoModal() {
    if (!isPatron) return alert("Action réservée au Patron.");
    document.getElementById('newCompoNom').value = '';
    document.getElementById('newCompoPrix').value = '0';
    renderCompoModalList();
    document.getElementById('addCompoModal').style.display = 'block';
}

function closeAddCompoModal() {
    document.getElementById('addCompoModal').style.display = 'none';
    refreshAfterCompoChange();
}

function renderCompoModalList() {
    const el = document.getElementById('compoModalList');
    if (!el) return;
    const compos = database.catalogue.filter(isCompo);
    if (compos.length === 0) {
        el.innerHTML = '<p style="color:#666;font-style:italic;font-size:0.85rem;padding:12px;text-align:center;">Aucune composition créée pour l\'instant.</p>';
        return;
    }
    el.innerHTML = `<table style="width:100%;border-collapse:collapse;">
        <thead><tr>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #444;color:var(--taxi-gold);font-size:0.72rem;text-transform:uppercase;">Nom</th>
            <th style="text-align:right;padding:7px 8px;border-bottom:1px solid #444;color:var(--taxi-gold);font-size:0.72rem;text-transform:uppercase;">Prix</th>
            <th style="padding:6px;border-bottom:1px solid #444;width:90px;"></th>
        </tr></thead>
        <tbody>
            ${compos.map(p => `
                <tr>
                    <td style="padding:8px;border-bottom:1px solid rgba(255,255,255,0.05);font-weight:600;">${p.nom}</td>
                    <td style="padding:8px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:right;color:var(--taxi-gold);font-weight:700;">${p.prix.toFixed(2)}$</td>
                    <td style="padding:8px;border-bottom:1px solid rgba(255,255,255,0.05);text-align:center;">
                        <div style="display:flex;gap:4px;justify-content:center;">
                            <button onclick="openEditCompoModal(${p.id})" style="background:rgba(127,255,212,0.12);border:1px solid rgba(127,255,212,0.35);color:var(--taxi-cyan);border-radius:4px;cursor:pointer;padding:3px 9px;font-size:0.8rem;font-family:'Rajdhani',sans-serif;font-weight:700;">✏️</button>
                            <button onclick="deleteCompo(${p.id})" style="background:rgba(231,76,60,0.2);border:1px solid var(--rp-red);color:var(--rp-red);border-radius:4px;cursor:pointer;padding:3px 9px;font-size:0.8rem;">🗑️</button>
                        </div>
                    </td>
                </tr>
            `).join('')}
        </tbody>
    </table>`;
}

function submitAddCompo() {
    const nom = document.getElementById('newCompoNom').value.trim();
    const prix = parseFloat(document.getElementById('newCompoPrix').value) || 0;
    if (!nom) { document.getElementById('newCompoNom').focus(); return alert("⚠️ Le nom est requis !"); }
    const existe = database.catalogue.find(c => c.nom.toLowerCase() === nom.toLowerCase());
    if (existe) return alert(`⚠️ "${nom}" existe déjà dans le catalogue !`);
    database.catalogue.push({ id: Date.now(), nom, prix });
    saveData();
    document.getElementById('newCompoNom').value = '';
    document.getElementById('newCompoPrix').value = '0';
    document.getElementById('newCompoNom').focus();
    renderCompoModalList();
}

function deleteCompo(id) {
    if (!isPatron) return;
    const p = database.catalogue.find(c => c.id === id);
    if (!p) return;
    if (!isCompo(p)) return alert("Ce service a un trajet associé — supprime-le depuis la page Trajets.");
    if (!confirm(`Supprimer la compo "${p.nom}" ?`)) return;
    database.catalogue = database.catalogue.filter(c => c.id !== id);
    saveData();
    renderCompoModalList();
    refreshAfterCompoChange();
}

// ==========================================
// MODAL ÉDITION COMPO
// ==========================================
function openEditCompoModal(id) {
    if (!isPatron) return;
    const p = database.catalogue.find(c => c.id === id);
    if (!p) return;
    document.getElementById('editCompoId').value = id;
    document.getElementById('editCompoNom').value = p.nom;
    document.getElementById('editCompoPrix').value = p.prix;
    document.getElementById('editCompoModal').style.display = 'block';
}

function closeEditCompoModal() {
    document.getElementById('editCompoModal').style.display = 'none';
}

function submitEditCompo() {
    const id = parseInt(document.getElementById('editCompoId').value);
    const nom = document.getElementById('editCompoNom').value.trim();
    const prix = parseFloat(document.getElementById('editCompoPrix').value) || 0;
    if (!nom) { document.getElementById('editCompoNom').focus(); return alert("⚠️ Le nom est requis !"); }

    const doublon = database.catalogue.find(c => c.nom.toLowerCase() === nom.toLowerCase() && c.id !== id);
    if (doublon) return alert(`⚠️ "${nom}" existe déjà dans le catalogue !`);

    const p = database.catalogue.find(c => c.id === id);
    if (!p) return;
    p.nom = nom;
    p.prix = prix;
    saveData();

    closeEditCompoModal();
    renderCompoModalList();
    refreshAfterCompoChange();
    alert(`✅ Composition "${nom}" mise à jour !`);
}

// ==========================================
// FORFAITS
// ==========================================
const FORMULES = [
    {
        id: 'basic',
        nom: 'BASIC',
        prix: 9000,
        couleur: 'var(--taxi-yellow)',
        bordure: 'rgba(255,215,0,0.5)',
        bg: 'rgba(255,215,0,0.07)',
        emoji: '🚕',
        avantages: [
            { label: 'Courses au choix', type: 'cocktail', qte: 2 }
        ],
        licorne: false
    },
    {
        id: 'confort',
        nom: 'CONFORT',
        prix: 18000,
        couleur: 'var(--taxi-amber)',
        bordure: 'rgba(255,170,0,0.5)',
        bg: 'rgba(255,170,0,0.07)',
        emoji: '🌟',
        avantages: [
            { label: 'Courses au choix', type: 'cocktail', qte: 2 },
            { label: 'Navette', type: 'metre', qte: 1 },
            { label: 'Option', type: 'snack', qte: 1 }
        ],
        licorne: false
    },
    {
        id: 'premium',
        nom: 'PREMIUM',
        prix: 22500,
        couleur: 'var(--taxi-cyan)',
        bordure: 'rgba(127,255,212,0.5)',
        bg: 'rgba(127,255,212,0.05)',
        emoji: '💎',
        avantages: [
            { label: 'Courses au choix', type: 'cocktail', qte: 3 },
            { label: 'Navette', type: 'metre', qte: 1 },
            { label: 'Options', type: 'snack', qte: 2 }
        ],
        licorne: false
    },
    {
        id: 'gold',
        nom: 'GOLD',
        prix: 37500,
        couleur: 'var(--taxi-gold)',
        bordure: 'rgba(255,215,0,0.5)',
        bg: 'rgba(255,215,0,0.07)',
        emoji: '⭐',
        avantages: [
            { label: 'Courses au choix', type: 'cocktail', qte: 4 },
            { label: 'Navettes', type: 'metre', qte: 2 },
            { label: 'Options', type: 'snack', qte: 2 }
        ],
        licorne: true
    }
];

let selectedFormule = null;
let formulesSelections = {};

function populateFormulesPage() {
    populateFormulesEmployeSelect();
    populateFormulesPartenariatSelect();
    renderFormuleSidePartenariats();
    renderFormulesCards();
}

function populateFormulesEmployeSelect() {
    const s = document.getElementById('formulesEmployeSelect');
    if (!s) return;
    const employes = database.employes.filter(e => e.nom !== 'Aucun');
    s.innerHTML = '<option value="">Sélectionner...</option>' +
        employes.map(e => `<option value="${e.nom}">${e.nom} — ${e.grade}</option>`).join('');
}

function populateFormulesPartenariatSelect() {
    const s = document.getElementById('formulesPartenariatSelect');
    if (!s) return;
    s.innerHTML = '<option value="">— Aucun partenariat —</option>' +
        database.partenariats.map(p =>
            `<option value="${p.id}">${p.nom} (-${(p.reduction*100).toFixed(0)}%)</option>`
        ).join('');
    updateFormulesTotalDisplay();
}

function renderFormuleSidePartenariats() {
    const el = document.getElementById('formulesPartenariatList');
    if (!el) return;
    if (database.partenariats.length === 0) {
        el.innerHTML = '<p style="color:#888;font-size:0.85rem;">Aucun partenariat.</p>';
        return;
    }
    el.innerHTML = database.partenariats.map(p =>
        `<div class="catalogue-item"><span class="catalogue-nom">${p.nom}</span><span class="catalogue-prix" style="color:var(--taxi-cyan);">-${(p.reduction*100).toFixed(0)}%</span></div>`
    ).join('');
}

function renderFormulesCards() {
    const el = document.getElementById('formulesCardsGrid');
    if (!el) return;
    el.innerHTML = FORMULES.map(f => `
        <div onclick="selectFormule('${f.id}')" id="formule-card-${f.id}"
            style="cursor:pointer;padding:16px;border-radius:10px;border:2px solid ${f.bordure};background:${f.bg};transition:all 0.2s;text-align:center;"
            onmouseover="this.style.transform='scale(1.04)'" onmouseout="this.style.transform='scale(1)'">
            <div style="font-size:1.8rem;margin-bottom:6px;">${f.emoji}</div>
            <div style="color:${f.couleur};font-weight:700;font-family:'Rajdhani',sans-serif;font-size:1rem;letter-spacing:1px;">${f.nom}</div>
            <div style="color:var(--taxi-gold);font-size:1.15rem;font-weight:700;margin-top:6px;">${f.prix.toLocaleString()}$</div>
            <div style="color:#aaa;font-size:0.72rem;margin-top:6px;line-height:1.5;">${f.avantages.map(a => `${a.qte}x ${a.label}`).join('<br>')}</div>
        </div>
    `).join('');
}

function selectFormule(id) {
    selectedFormule = FORMULES.find(f => f.id === id);
    if (!selectedFormule) return;

    FORMULES.forEach(f => {
        const card = document.getElementById('formule-card-' + f.id);
        if (card) card.style.boxShadow = f.id === id ? '0 0 20px ' + f.bordure : 'none';
    });

    formulesSelections = {};
    buildFormulesItemsSelectors();

    document.getElementById('formulesDetailTitre').innerText = selectedFormule.emoji + ' Forfait ' + selectedFormule.nom;
    document.getElementById('formulesDetailPrix').innerText = selectedFormule.prix.toLocaleString() + '$';
    document.getElementById('formulesDetailBox').style.display = 'block';
    document.getElementById('formulesLicorneNote').style.display = selectedFormule.licorne ? 'block' : 'none';

    updateFormulesTotalDisplay();
}

function buildFormulesItemsSelectors() {
    const el = document.getElementById('formulesItemsSelectors');
    if (!el || !selectedFormule) return;

    const recettes = database.recettes || [];
    const catalogue = database.catalogue || [];

    // Courses = trajets qui ne sont pas navettes/options
    const cocktailsList = recettes.filter(r => {
        const n = r.nom.toLowerCase();
        return !n.includes('navette') && !n.includes('longue distance') && !n.includes('option') && !n.includes('pack');
    });

    // Navettes = trajets dont le nom contient navette/longue distance
    const metreSet = new Map();
    recettes.filter(r => { const n=r.nom.toLowerCase(); return n.includes('navette')||n.includes('longue distance'); })
        .forEach(r => { const p=catalogue.find(c=>c.nom.toLowerCase()===r.nom.toLowerCase()); metreSet.set(r.nom,{nom:r.nom,prix:p?p.prix:0}); });
    catalogue.filter(c => { const n=c.nom.toLowerCase(); return n.includes('navette')||n.includes('longue distance'); })
        .forEach(c => { if(!metreSet.has(c.nom)) metreSet.set(c.nom,{nom:c.nom,prix:c.prix||0}); });
    const metresList = Array.from(metreSet.values());

    // Options = items dont le nom contient option/pack/supplément
    const snackSet = new Map();
    catalogue.filter(c => { const n=c.nom.toLowerCase(); return n.includes('option')||n.includes('pack')||n.includes('supplément')||n.includes('supplement'); })
        .forEach(c => { snackSet.set(c.nom,{nom:c.nom,prix:c.prix||0}); });
    const snacksList = Array.from(snackSet.values());

    el.innerHTML = selectedFormule.avantages.map(avantage => {
        let slots = '';
        for (let i = 0; i < avantage.qte; i++) {
            const slotKey = avantage.type + '_' + i;
            let options = '<option value="">— Choisir —</option>';

            if (avantage.type === 'cocktail') {
                if (cocktailsList.length > 0) {
                    options += cocktailsList.map(r => {
                        const prod = catalogue.find(c => c.nom.toLowerCase() === r.nom.toLowerCase());
                        const prix = prod ? prod.prix : 0;
                        return `<option value="cocktail|${r.id}|${r.nom}|${prix}">${r.nom} (${prix.toLocaleString()}$)</option>`;
                    }).join('');
                } else {
                    options = '<option value="cocktail|libre|Course|0">Course (inclus dans forfait)</option>';
                }
            } else if (avantage.type === 'metre') {
                if (metresList.length > 0) {
                    options += metresList.map(m => `<option value="metre|m_${m.nom}|${m.nom}|${m.prix}">${m.nom} (${m.prix.toLocaleString()}$)</option>`).join('');
                } else {
                    options = '<option value="metre|inclus|Navette|0">Navette (incluse)</option>';
                }
            } else if (avantage.type === 'snack') {
                if (snacksList.length > 0) {
                    options += snacksList.map(s => `<option value="snack|s_${s.nom}|${s.nom}|${s.prix}">${s.nom} (${s.prix.toLocaleString()}$)</option>`).join('');
                } else {
                    options = '<option value="snack|inclus|Option|0">Option (incluse)</option>';
                }
            }

            const autoSelect = !options.includes('— Choisir —');
            slots += `
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <span style="color:#aaa;font-size:0.8rem;min-width:28px;text-align:right;">#${i+1}</span>
                    <select data-slot="${slotKey}" onchange="onFormulesItemChange('${slotKey}', this)"
                        style="flex:1;padding:7px;background:rgba(255,255,255,0.07);color:white;border:1px solid rgba(255,255,255,0.2);border-radius:5px;font-family:'Rajdhani',sans-serif;font-size:0.92rem;">
                        ${options}
                    </select>
                </div>`;
        }

        return `
            <div style="margin-bottom:16px;background:rgba(255,255,255,0.03);border-radius:8px;padding:12px;">
                <div style="color:${selectedFormule.couleur};font-size:0.78rem;text-transform:uppercase;letter-spacing:1px;font-weight:700;margin-bottom:10px;">
                    ${avantage.qte}x ${avantage.label}
                </div>
                ${slots}
            </div>`;
    }).join('');

    document.querySelectorAll('#formulesItemsSelectors select').forEach(sel => {
        if (sel.options.length === 1) onFormulesItemChange(sel.dataset.slot, sel);
    });

    updateFormulesTotalDisplay();
}

function onFormulesItemChange(slotKey, selectEl) {
    const val = selectEl.value;
    if (!val) {
        delete formulesSelections[slotKey];
    } else {
        const parts = val.split('|');
        formulesSelections[slotKey] = { type: parts[0], id: parts[1], nom: parts[2], prix: parseFloat(parts[3]) || 0 };
    }
    renderFormulesRecap();
    updateFormulesTotalDisplay();
}

function updateFormulesTotalDisplay() {
    if (!selectedFormule) {
        const t = document.getElementById('formulesTotalAffiche');
        if (t) t.innerText = '0.00';
        return;
    }

    const partSelect = document.getElementById('formulesPartenariatSelect');
    const partId = partSelect ? parseInt(partSelect.value) : null;
    const partenariat = database.partenariats.find(p => p.id === partId);
    const reduction = partenariat ? partenariat.reduction : 0;
    const totalFinal = selectedFormule.prix * (1 - reduction);

    const totalEl = document.getElementById('formulesTotalAffiche');
    if (totalEl) totalEl.innerText = totalFinal.toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2});

    const reductLabel = document.getElementById('formulesReductionLabel');
    if (reductLabel) {
        reductLabel.style.display = reduction > 0 ? 'block' : 'none';
        reductLabel.innerText = reduction > 0
            ? '🏷️ Réduction ' + partenariat.nom + ' : -' + (reduction*100).toFixed(0) + '% (prix forfait : ' + selectedFormule.prix.toLocaleString() + '$)'
            : '';
    }
}

function renderFormulesRecap() {
    const el = document.getElementById('formulesRecapTable');
    if (!el || !selectedFormule) return;

    let rows = `<tr style="background:rgba(255,255,255,0.03);">
        <td style="padding:8px 10px;font-weight:700;color:${selectedFormule.couleur};">${selectedFormule.emoji} Forfait ${selectedFormule.nom}</td>
        <td style="padding:8px 10px;text-align:center;color:#aaa;">1</td>
        <td style="padding:8px 10px;text-align:right;color:var(--taxi-gold);font-weight:700;">${selectedFormule.prix.toLocaleString()}$</td>
    </tr>`;

    const grouped = {};
    Object.values(formulesSelections).forEach(sel => { grouped[sel.nom] = (grouped[sel.nom] || 0) + 1; });
    Object.entries(grouped).forEach(([nom, qte]) => {
        rows += `<tr>
            <td style="padding:6px 10px 6px 24px;color:#ccc;font-size:0.88rem;">↳ ${nom}</td>
            <td style="padding:6px 10px;text-align:center;color:#aaa;font-size:0.88rem;">${qte}</td>
            <td style="padding:6px 10px;text-align:right;color:#aaa;font-size:0.88rem;">inclus</td>
        </tr>`;
    });

    el.innerHTML = rows;
}

function resetFormuleSelection() {
    selectedFormule = null;
    formulesSelections = {};
    document.getElementById('formulesDetailBox').style.display = 'none';
    const t = document.getElementById('formulesTotalAffiche');
    if (t) t.innerText = '0.00';
    FORMULES.forEach(f => {
        const card = document.getElementById('formule-card-' + f.id);
        if (card) card.style.boxShadow = 'none';
    });
    const empSel = document.getElementById('formulesEmployeSelect');
    const partSel = document.getElementById('formulesPartenariatSelect');
    if (empSel) empSel.value = '';
    if (partSel) partSel.value = '';
}

function processFormule() {
    if (!isPatron && !currentEmployee) return alert("🔒 Tu dois te connecter à ton compte chauffeur pour valider.");
    const chauffeurNom = document.getElementById('formulesEmployeSelect').value;
    if (!chauffeurNom) return alert("Sélectionne un chauffeur !");
    if (!selectedFormule) return alert("Sélectionne un forfait !");

    const emptySelects = document.querySelectorAll('#formulesItemsSelectors select');
    let hasEmpty = false;
    emptySelects.forEach(s => { if (s.value === '' && s.options.length > 1) hasEmpty = true; });
    if (hasEmpty) return alert("⚠️ Sélectionne tous les services du forfait avant de valider !");

    const partSelect = document.getElementById('formulesPartenariatSelect');
    const partId = partSelect ? parseInt(partSelect.value) : null;
    const partenariat = database.partenariats.find(p => p.id === partId);
    const reduction = partenariat ? partenariat.reduction : 0;
    const totalFinal = selectedFormule.prix * (1 - reduction);

    const selDetail = Object.values(formulesSelections).map(s => '  • ' + s.nom).join('\n') || '  • Services inclus';
    const reductStr = reduction > 0 ? '\n🏷️ Réduction ' + partenariat.nom + ': -' + (reduction*100).toFixed(0) + '%' : '';
    const goldStr = selectedFormule.licorne ? '\n⭐ -30% sur la prochaine course (à appliquer manuellement).' : '';

    if (!confirm('Forfait ' + selectedFormule.nom + ' pour ' + chauffeurNom + ' :\n\n' + selDetail + reductStr + goldStr + '\n\n💰 TOTAL : ' + totalFinal.toLocaleString() + '$\n\nConfirmer ?')) return;

    const emp = database.employes.find(e => e.nom === chauffeurNom);
    if (!emp) return;

    emp.ventes.push({
        produitNom: 'Forfait ' + selectedFormule.nom,
        prix: selectedFormule.prix,
        qte: 1,
        total: totalFinal,
        date: new Date().toLocaleDateString('fr-FR')
    });

    Object.values(formulesSelections).forEach(sel => {
        if (sel.type === 'cocktail') deductStocksForSale(sel.nom, 1);
    });

    emp.apportClient += totalFinal;
    sendToGoogleSheet(chauffeurNom, 'Forfait ' + selectedFormule.nom, 1, totalFinal.toFixed(2));
    saveData();
    renderEmployeeTable();
    updateDashboard();
    resetFormuleSelection();
    alert('✅ Forfait ' + selectedFormule.nom + ' enregistré ! Total : ' + totalFinal.toLocaleString() + '$');
}