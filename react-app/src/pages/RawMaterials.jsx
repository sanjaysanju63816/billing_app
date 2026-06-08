import React, { useState, useMemo } from 'react';
import { useFirestore } from '../hooks/useFirestore';
import { useMessaging } from '../context/MessagingContext';
import { useDevice } from '../context/DeviceContext';
import { Plus, Trash2, Edit3, Search, AlertTriangle, Layers, Barcode, ShieldAlert } from 'lucide-react';

export default function RawMaterials() {
    const { showToast, showConfirm } = useMessaging();
    const { docs: rawMaterials, loading, addDocument, deleteDocument, updateDocument } = useFirestore('raw_materials');
    const { docs: suppliers } = useFirestore('suppliers');
    const { isMobile } = useDevice();

    const [searchTerm, setSearchTerm] = useState('');
    const [filterCategory, setFilterCategory] = useState('all');
    const [showAddForm, setShowAddForm] = useState(false);
    const [editingItem, setEditingItem] = useState(null);

    const userRole = (sessionStorage.getItem('fb_user_role') || '').toLowerCase();
    const userBranchId = sessionStorage.getItem('fb_user_branch_id') || 'main';
    const userBranchName = sessionStorage.getItem('fb_user_station') || 'Main Branch';

    // Form state
    const [formData, setFormData] = useState({
        name: '',
        category: 'Dairy',
        baseUnit: 'kg',
        minStockLevel: '',
        purchasePrice: '',
        supplierId: '',
        barcode: '',
        batchNo: '',
        expiryDate: '',
        initialStock: '0'
    });

    const categories = ['Dairy', 'Meat & Seafood', 'Vegetables', 'Groceries', 'Beverages', 'Packaging', 'Spices & Oils'];
    const units = ['kg', 'gram', 'litre', 'ml', 'piece'];

    // Filtered materials
    const filteredMaterials = useMemo(() => {
        return rawMaterials.filter(item => {
            const matchesSearch = item.name?.toLowerCase().includes(searchTerm.toLowerCase()) || 
                                  item.barcode?.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesCategory = filterCategory === 'all' || item.category === filterCategory;
            return matchesSearch && matchesCategory;
        });
    }, [rawMaterials, searchTerm, filterCategory]);

    // Computed stock stats
    const stats = useMemo(() => {
        let totalVal = 0;
        let lowStockCount = 0;
        
        rawMaterials.forEach(item => {
            const stockQty = item.stock?.[userBranchId] || 0;
            totalVal += stockQty * (item.purchasePrice || 0);
            if (stockQty <= (item.minStockLevel || 0)) {
                lowStockCount++;
            }
        });

        return {
            totalValue: totalVal,
            lowStockCount,
            totalItems: rawMaterials.length
        };
    }, [rawMaterials, userBranchId]);

    const handleSave = async (e) => {
        e.preventDefault();
        if (!formData.name || !formData.purchasePrice || formData.minStockLevel === '') {
            showToast('Please fill required fields: Name, Price, and Min Stock Level', 'error');
            return;
        }

        const price = parseFloat(formData.purchasePrice) || 0;
        const minStock = parseFloat(formData.minStockLevel) || 0;
        const initStock = parseFloat(formData.initialStock) || 0;

        if (editingItem) {
            // Edit existing
            const updatedStock = { ...(editingItem.stock || {}) };
            // Don't overwrite other branch stocks, just edit this branch's stock if initialStock changed
            if (initStock !== (editingItem.stock?.[userBranchId] || 0)) {
                updatedStock[userBranchId] = initStock;
            }

            try {
                await updateDocument(editingItem.id, {
                    name: formData.name,
                    category: formData.category,
                    baseUnit: formData.baseUnit,
                    minStockLevel: minStock,
                    purchasePrice: price,
                    supplierId: formData.supplierId,
                    barcode: formData.barcode,
                    batchNo: formData.batchNo,
                    expiryDate: formData.expiryDate,
                    stock: updatedStock
                });
                showToast('Raw material updated!', 'success');
                setEditingItem(null);
                setShowAddForm(false);
                resetForm();
            } catch (err) {
                showToast('Failed to update: ' + err.message, 'error');
            }
        } else {
            // Add new
            const newStock = { [userBranchId]: initStock };
            try {
                await addDocument({
                    name: formData.name,
                    category: formData.category,
                    baseUnit: formData.baseUnit,
                    minStockLevel: minStock,
                    purchasePrice: price,
                    supplierId: formData.supplierId,
                    barcode: formData.barcode,
                    batchNo: formData.batchNo,
                    expiryDate: formData.expiryDate,
                    stock: newStock,
                    companyId: sessionStorage.getItem('fb_user_company_id')
                });
                showToast('Raw material registered!', 'success');
                setShowAddForm(false);
                resetForm();
            } catch (err) {
                showToast('Failed to add: ' + err.message, 'error');
            }
        }
    };

    const startEdit = (item) => {
        setEditingItem(item);
        setFormData({
            name: item.name || '',
            category: item.category || 'Dairy',
            baseUnit: item.baseUnit || 'kg',
            minStockLevel: String(item.minStockLevel || 0),
            purchasePrice: String(item.purchasePrice || 0),
            supplierId: item.supplierId || '',
            barcode: item.barcode || '',
            batchNo: item.batchNo || '',
            expiryDate: item.expiryDate || '',
            initialStock: String(item.stock?.[userBranchId] || 0)
        });
        setShowAddForm(true);
    };

    const handleDelete = (id) => {
        showConfirm({
            title: 'Delete Raw Material',
            message: 'Are you sure? This will remove the raw material and all recipe links.',
            onConfirm: async () => {
                try {
                    await deleteDocument(id);
                    showToast('Material deleted!', 'success');
                } catch (err) {
                    showToast('Error deleting: ' + err.message, 'error');
                }
            }
        });
    };

    const resetForm = () => {
        setFormData({
            name: '',
            category: 'Dairy',
            baseUnit: 'kg',
            minStockLevel: '',
            purchasePrice: '',
            supplierId: '',
            barcode: '',
            batchNo: '',
            expiryDate: '',
            initialStock: '0'
        });
    };

    if (loading) {
        return <div className="page active" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>Loading Raw Materials...</div>;
    }

    return (
        <div className="page active" id="page-raw-materials">
            <div className="pg-header">
                <div>
                    <h1 className="pg-title">🥦 Raw Material Inventory</h1>
                    <p className="pg-sub">Manage ingredient inventory levels, suppliers, and purchase pricing for <strong>{userBranchName}</strong></p>
                </div>
                <div className="pg-actions">
                    <button className="btn btn-primary" onClick={() => { setEditingItem(null); resetForm(); setShowAddForm(!showAddForm); }}>
                        <Plus size={16} /> {showAddForm ? 'View Materials List' : 'Add Ingredient'}
                    </button>
                </div>
            </div>

            {/* Stats Grid */}
            <div className="stats-grid">
                <div className="stat-card">
                    <div className="sc-icon" style={{ background: '#e0e7ff', color: '#4f46e5' }}>🍱</div>
                    <div>
                        <div className="sc-val">{stats.totalItems}</div>
                        <div className="sc-lbl">Total Ingredients</div>
                    </div>
                </div>
                <div className="stat-card">
                    <div className="sc-icon" style={{ background: '#fee2e2', color: '#ef4444' }}>⚠️</div>
                    <div>
                        <div className="sc-val" style={{ color: '#ef4444' }}>{stats.lowStockCount}</div>
                        <div className="sc-lbl">Low Stock Items</div>
                    </div>
                </div>
                <div className="stat-card">
                    <div className="sc-icon" style={{ background: '#d1fae5', color: '#10b981' }}>₹</div>
                    <div>
                        <div className="sc-val">₹{stats.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                        <div className="sc-lbl">Valuation ({userBranchName})</div>
                    </div>
                </div>
            </div>

            {showAddForm ? (
                <div className="form-card" style={{ background: 'white', padding: '2rem', borderRadius: '16px', border: '1px solid var(--border)' }}>
                    <h3 style={{ marginBottom: '1.5rem', fontWeight: 800 }}>{editingItem ? '✏️ Edit Raw Material Master' : '🥦 Add New Ingredient'}</h3>
                    <form onSubmit={handleSave}>
                        <div className="f-row3">
                            <div className="f-group">
                                <label>Ingredient Name *</label>
                                <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} placeholder="e.g. Mozzarella Cheese" required />
                            </div>
                            <div className="f-group">
                                <label>Category</label>
                                <select value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })}>
                                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </div>
                            <div className="f-group">
                                <label>Base Unit</label>
                                <select value={formData.baseUnit} onChange={e => setFormData({ ...formData, baseUnit: e.target.value })}>
                                    {units.map(u => <option key={u} value={u}>{u}</option>)}
                                </select>
                            </div>
                        </div>

                        <div className="f-row3" style={{ marginTop: '1rem' }}>
                            <div className="f-group">
                                <label>Purchase Price (₹ per unit) *</label>
                                <input type="number" step="0.01" value={formData.purchasePrice} onChange={e => setFormData({ ...formData, purchasePrice: e.target.value })} placeholder="0.00" required />
                            </div>
                            <div className="f-group">
                                <label>Minimum Stock Alert Level *</label>
                                <input type="number" step="0.001" value={formData.minStockLevel} onChange={e => setFormData({ ...formData, minStockLevel: e.target.value })} placeholder="e.g. 5" required />
                            </div>
                            <div className="f-group">
                                <label>Current Branch Stock Qty</label>
                                <input type="number" step="0.001" value={formData.initialStock} onChange={e => setFormData({ ...formData, initialStock: e.target.value })} placeholder="0" />
                            </div>
                        </div>

                        <div className="f-row3" style={{ marginTop: '1rem' }}>
                            <div className="f-group">
                                <label>Preferred Supplier</label>
                                <select value={formData.supplierId} onChange={e => setFormData({ ...formData, supplierId: e.target.value })}>
                                    <option value="">-- Select Supplier --</option>
                                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </select>
                            </div>
                            <div className="f-group">
                                <label>Barcode / QR Code</label>
                                <input type="text" value={formData.barcode} onChange={e => setFormData({ ...formData, barcode: e.target.value })} placeholder="Scan or enter barcode" />
                            </div>
                            <div className="f-group">
                                <label>Batch No (Optional)</label>
                                <input type="text" value={formData.batchNo} onChange={e => setFormData({ ...formData, batchNo: e.target.value })} placeholder="Batch ID" />
                            </div>
                        </div>

                        <div className="f-row2" style={{ marginTop: '1rem', width: '66%' }}>
                            <div className="f-group">
                                <label>Expiry Date</label>
                                <input type="date" value={formData.expiryDate} onChange={e => setFormData({ ...formData, expiryDate: e.target.value })} />
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end', marginTop: '2rem' }}>
                            <button type="button" className="btn btn-outline" onClick={() => { setShowAddForm(false); resetForm(); }}>Cancel</button>
                            <button type="submit" className="btn btn-primary">{editingItem ? 'Save Updates' : 'Add Raw Material'}</button>
                        </div>
                    </form>
                </div>
            ) : (
                <div className="table-card" style={{ background: 'white', borderRadius: '16px', border: '1px solid var(--border)' }}>
                    <div className="tc-header" style={{ padding: '1rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                        <div style={{ display: 'flex', gap: '1rem', flex: 1, minWidth: '300px' }}>
                            <div className="search-bar-premium" style={{ width: '100%', maxWidth: '350px', display: 'flex', alignItems: 'center', background: '#f8fafc', padding: '6px 12px', borderRadius: '100px', border: '1px solid var(--border)' }}>
                                <Search size={16} style={{ color: 'var(--muted)', marginRight: '8px' }} />
                                <input type="text" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Search raw materials..." style={{ background: 'none', border: 'none', outline: 'none', width: '100%' }} />
                            </div>
                            <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)} style={{ padding: '8px 16px', borderRadius: '100px', border: '1px solid var(--border)', background: '#f8fafc', color: 'var(--ink)' }}>
                                <option value="all">All Categories</option>
                                {categories.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </div>
                    </div>

                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Category</th>
                                <th>Unit Price</th>
                                <th>Min Level</th>
                                <th>Current Stock</th>
                                <th>Supplier</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredMaterials.length === 0 ? (
                                <tr>
                                    <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>
                                        No raw materials found. Add ingredients using the "Add Ingredient" button above.
                                    </td>
                                </tr>
                            ) : (
                                filteredMaterials.map(item => {
                                    const stockQty = item.stock?.[userBranchId] || 0;
                                    const minLevel = item.minStockLevel || 0;
                                    const supplierName = suppliers.find(s => s.id === item.supplierId)?.name || 'Direct Procurement';
                                    const isLow = stockQty <= minLevel;

                                    return (
                                        <tr key={item.id}>
                                            <td style={{ fontWeight: 700 }}>
                                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                    <span>{item.name}</span>
                                                    {item.barcode && <span style={{ fontSize: '0.65rem', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: '3px' }}><Barcode size={10} /> {item.barcode}</span>}
                                                </div>
                                            </td>
                                            <td>
                                                <span style={{ fontSize: '0.75rem', padding: '3px 8px', background: '#f1f5f9', borderRadius: '100px', fontWeight: 600 }}>{item.category}</span>
                                            </td>
                                            <td style={{ fontWeight: 600 }}>₹{item.purchasePrice?.toFixed(2)} <small style={{ color: 'var(--muted)' }}>/ {item.baseUnit}</small></td>
                                            <td>{minLevel} {item.baseUnit}</td>
                                            <td style={{ fontWeight: 800, color: isLow ? '#ef4444' : 'inherit' }}>
                                                {stockQty.toFixed(3)} {item.baseUnit}
                                            </td>
                                            <td>{supplierName}</td>
                                            <td>
                                                {isLow ? (
                                                    <span className="status-badge pending" style={{ background: '#fee2e2', color: '#ef4444', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                        <AlertTriangle size={12} /> Low Stock
                                                    </span>
                                                ) : (
                                                    <span className="status-badge paid" style={{ background: '#d1fae5', color: '#10b981' }}>Healthy</span>
                                                )}
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                    <button className="btn btn-ghost btn-sm" onClick={() => startEdit(item)} style={{ padding: '6px' }} title="Edit"><Edit3 size={14} /></button>
                                                    <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(item.id)} style={{ padding: '6px', color: '#ef4444' }} title="Delete"><Trash2 size={14} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
