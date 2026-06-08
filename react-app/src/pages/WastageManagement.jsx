import React, { useState, useMemo } from 'react';
import { useFirestore } from '../hooks/useFirestore';
import { useMessaging } from '../context/MessagingContext';
import { AlertCircle, Trash2, CheckCircle, XCircle, Search, Plus } from 'lucide-react';

export default function WastageManagement() {
    const { showToast, showConfirm } = useMessaging();
    const { docs: rawMaterials, updateDocument: updateMaterial } = useFirestore('raw_materials');
    const { docs: wastageRecords, loading, addDocument, updateDocument, deleteDocument } = useFirestore('wastage');
    const { addDocument: addLedger } = useFirestore('stock_ledger');

    const [showAddForm, setShowAddForm] = useState(false);
    
    // Form state
    const [formData, setFormData] = useState({
        materialId: '',
        qty: '',
        type: 'SPOILAGE',
        notes: ''
    });

    const userRole = (sessionStorage.getItem('fb_user_role') || '').toLowerCase();
    const userBranchId = sessionStorage.getItem('fb_user_branch_id') || 'main';
    const userBranchName = sessionStorage.getItem('fb_user_station') || 'Main Branch';
    const userName = sessionStorage.getItem('fb_user_name') || 'Staff';

    // Filters and listing
    const recentWastages = useMemo(() => {
        const sorted = [...wastageRecords].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        return sorted.filter(w => userRole === 'owner' || w.branchId === userBranchId);
    }, [wastageRecords, userBranchId, userRole]);

    const handleReportWastage = async (e) => {
        e.preventDefault();
        if (!formData.materialId || !formData.qty || parseFloat(formData.qty) <= 0) {
            showToast('Please select an ingredient and enter a valid quantity.', 'error');
            return;
        }

        const qtyVal = parseFloat(formData.qty);
        const material = rawMaterials.find(m => m.id === formData.materialId);
        if (!material) return;

        // Auto-approve if owner or admin, otherwise status is pending
        const autoApprove = userRole === 'owner' || userRole === 'admin';
        const recordStatus = autoApprove ? 'APPROVED' : 'PENDING';

        try {
            const newWastageId = await addDocument({
                materialId: formData.materialId,
                materialName: material.name,
                qty: qtyVal,
                baseUnit: material.baseUnit,
                type: formData.type,
                notes: formData.notes,
                reportedBy: userName,
                approvedBy: autoApprove ? userName : '',
                status: recordStatus,
                branchId: userBranchId,
                branchName: userBranchName,
                createdAt: new Date().toISOString(),
                companyId: sessionStorage.getItem('fb_user_company_id')
            });

            // If auto-approved, deduct stock and write ledger immediately
            if (autoApprove) {
                const currentStock = material.stock?.[userBranchId] || 0;
                const newStockQty = Math.max(0, currentStock - qtyVal);
                const updatedStock = { ...(material.stock || {}), [userBranchId]: newStockQty };
                
                await updateMaterial(material.id, { stock: updatedStock });

                await addLedger({
                    branchId: userBranchId,
                    materialId: material.id,
                    txnType: 'WASTAGE',
                    qtyChange: -qtyVal,
                    runningStock: newStockQty,
                    referenceId: newWastageId,
                    notes: `Wastage (${formData.type}): ${formData.notes || 'No description'}`
                });
                
                showToast('Wastage approved and inventory updated!', 'success');
            } else {
                showToast('Wastage logged! Pending manager approval.', 'info');
            }

            setShowAddForm(false);
            setFormData({ materialId: '', qty: '', type: 'SPOILAGE', notes: '' });
        } catch (err) {
            showToast('Failed to log wastage: ' + err.message, 'error');
        }
    };

    const handleApprove = async (record) => {
        const material = rawMaterials.find(m => m.id === record.materialId);
        if (!material) {
            showToast('Raw material no longer exists in system.', 'error');
            return;
        }

        showConfirm({
            title: 'Approve Wastage',
            message: `Approve and deduct ${record.qty} ${record.baseUnit} of ${record.materialName} from stock?`,
            onConfirm: async () => {
                try {
                    const currentStock = material.stock?.[record.branchId] || 0;
                    const newStockQty = Math.max(0, currentStock - record.qty);
                    const updatedStock = { ...(material.stock || {}), [record.branchId]: newStockQty };

                    // Update Material Stock
                    await updateMaterial(material.id, { stock: updatedStock });

                    // Update Wastage Record Status
                    await updateDocument(record.id, {
                        status: 'APPROVED',
                        approvedBy: userName
                    });

                    // Add Ledger Entry
                    await addLedger({
                        branchId: record.branchId,
                        materialId: record.materialId,
                        txnType: 'WASTAGE',
                        qtyChange: -record.qty,
                        runningStock: newStockQty,
                        referenceId: record.id,
                        notes: `Approved Wastage (${record.type}): ${record.notes || ''}`
                    });

                    showToast('Wastage approved and stock adjusted.', 'success');
                } catch (err) {
                    showToast('Approval failed: ' + err.message, 'error');
                }
            }
        });
    };

    const handleReject = async (id) => {
        showConfirm({
            title: 'Reject Wastage',
            message: 'Reject this wastage report? It will not affect inventory.',
            onConfirm: async () => {
                try {
                    await updateDocument(id, {
                        status: 'REJECTED',
                        approvedBy: userName
                    });
                    showToast('Wastage report rejected.', 'info');
                } catch (err) {
                    showToast('Error: ' + err.message, 'error');
                }
            }
        });
    };

    return (
        <div className="page active" id="page-wastage">
            <div className="pg-header">
                <div>
                    <h1 className="pg-title">🗑 Kitchen Wastage Tracking</h1>
                    <p className="pg-sub">Log kitchen spills, spoilage, and expired items. Manager approval is required for deductions.</p>
                </div>
                <div className="pg-actions">
                    <button className="btn btn-primary" onClick={() => setShowAddForm(!showAddForm)}>
                        <Plus size={16} /> {showAddForm ? 'View Wastage Logs' : 'Report Spoilage/Wastage'}
                    </button>
                </div>
            </div>

            {showAddForm ? (
                <div className="form-card" style={{ background: 'white', padding: '2rem', borderRadius: '16px', border: '1px solid var(--border)' }}>
                    <h3 style={{ marginBottom: '1.5rem', fontWeight: 800 }}>📋 Report Spoilage & Damage</h3>
                    <form onSubmit={handleReportWastage}>
                        <div className="f-row3">
                            <div className="f-group">
                                <label>Select Ingredient *</label>
                                <select
                                    value={formData.materialId}
                                    onChange={e => setFormData({ ...formData, materialId: e.target.value })}
                                    required
                                >
                                    <option value="">-- Choose Raw Material --</option>
                                    {rawMaterials.map(m => (
                                        <option key={m.id} value={m.id}>{m.name} ({m.baseUnit})</option>
                                    ))}
                                </select>
                            </div>
                            <div className="f-group">
                                <label>Wastage Quantity *</label>
                                <input
                                    type="number"
                                    step="0.001"
                                    value={formData.qty}
                                    onChange={e => setFormData({ ...formData, qty: e.target.value })}
                                    placeholder="Qty to deduct"
                                    required
                                />
                            </div>
                            <div className="f-group">
                                <label>Wastage Type</label>
                                <select
                                    value={formData.type}
                                    onChange={e => setFormData({ ...formData, type: e.target.value })}
                                >
                                    <option value="SPOILAGE">SPOILAGE (Expired/Bad)</option>
                                    <option value="KITCHEN_WASTAGE">KITCHEN WASTAGE (Burnt/Dropped)</option>
                                    <option value="DAMAGE">DAMAGE (Pest/Water)</option>
                                    <option value="EXPIRED">EXPIRED STOCK</option>
                                </select>
                            </div>
                        </div>

                        <div className="f-row2" style={{ marginTop: '1rem', width: '66%' }}>
                            <div className="f-group">
                                <label>Reason / Details</label>
                                <input
                                    type="text"
                                    value={formData.notes}
                                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                                    placeholder="Enter descriptive detail for wastage audit"
                                />
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end', marginTop: '2rem' }}>
                            <button type="button" className="btn btn-outline" onClick={() => setShowAddForm(false)}>Cancel</button>
                            <button type="submit" className="btn btn-primary">File Wastage Report</button>
                        </div>
                    </form>
                </div>
            ) : (
                <div className="table-card" style={{ background: 'white', borderRadius: '16px', border: '1px solid var(--border)' }}>
                    <div className="tc-header" style={{ padding: '1.25rem' }}>
                        <span className="tc-title">Recent Wastage Log</span>
                    </div>

                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Date</th>
                                <th>Ingredient</th>
                                <th>Quantity</th>
                                <th>Wastage Type</th>
                                <th>Reported By</th>
                                <th>Notes</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan="8" style={{ textAlign: 'center', padding: '2rem' }}>Loading logs...</td>
                                </tr>
                            ) : recentWastages.length === 0 ? (
                                <tr>
                                    <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>
                                        No wastage logged recently.
                                    </td>
                                </tr>
                            ) : (
                                recentWastages.map(w => {
                                    const dateStr = w.createdAt ? new Date(w.createdAt).toLocaleDateString() : '-';
                                    const isPending = w.status === 'PENDING';
                                    const isApproved = w.status === 'APPROVED';
                                    const isRejected = w.status === 'REJECTED';
                                    const canApprove = userRole === 'owner' || userRole === 'admin';

                                    return (
                                        <tr key={w.id}>
                                            <td style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>{dateStr}</td>
                                            <td style={{ fontWeight: 700 }}>{w.materialName}</td>
                                            <td style={{ fontWeight: 800 }}>{w.qty.toFixed(3)} {w.baseUnit}</td>
                                            <td>
                                                <span style={{ fontSize: '0.75rem', fontWeight: 700 }}>{w.type.replace('_', ' ')}</span>
                                            </td>
                                            <td>{w.reportedBy}</td>
                                            <td style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{w.notes || '-'}</td>
                                            <td>
                                                {isPending && <span className="status-badge pending">Pending Manager</span>}
                                                {isApproved && <span className="status-badge paid">Approved</span>}
                                                {isRejected && <span className="status-badge cancel">Rejected</span>}
                                            </td>
                                            <td>
                                                {isPending && canApprove ? (
                                                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                                                        <button 
                                                            className="btn btn-ghost btn-sm" 
                                                            onClick={() => handleApprove(w)} 
                                                            style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '3px' }}
                                                        >
                                                            <CheckCircle size={14} /> Approve
                                                        </button>
                                                        <button 
                                                            className="btn btn-ghost btn-sm" 
                                                            onClick={() => handleReject(w.id)} 
                                                            style={{ color: '#ef4444', display: 'flex', alignItems: 'center', gap: '3px' }}
                                                        >
                                                            <XCircle size={14} /> Reject
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                                                        {isApproved ? `Approved by ${w.approvedBy || 'Admin'}` : 'No Action'}
                                                    </span>
                                                )}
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
