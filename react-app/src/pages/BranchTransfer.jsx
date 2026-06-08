import React, { useState, useMemo } from 'react';
import { useFirestore } from '../hooks/useFirestore';
import { useMessaging } from '../context/MessagingContext';
import { MoveRight, Plus, Trash2, ArrowRightLeft, CheckCircle, XCircle } from 'lucide-react';

export default function BranchTransfer() {
    const { showToast, showConfirm } = useMessaging();
    const { docs: rawMaterials, updateDocument: updateMaterial } = useFirestore('raw_materials');
    const { docs: branches } = useFirestore('branches');
    const { docs: transfers, loading, addDocument, updateDocument } = useFirestore('stock_transfers');
    const { addDocument: addLedger } = useFirestore('stock_ledger');

    const [showForm, setShowForm] = useState(false);
    
    // Transfer form state
    const [targetBranchId, setTargetBranchId] = useState('');
    const [selectedItems, setSelectedItems] = useState([]);
    
    // Single item add state
    const [selectedMaterialId, setSelectedMaterialId] = useState('');
    const [transferQty, setTransferQty] = useState('');

    const userBranchId = sessionStorage.getItem('fb_user_branch_id') || 'main';
    const userBranchName = sessionStorage.getItem('fb_user_station') || 'Main Branch';
    const userRole = sessionStorage.getItem('fb_user_role') || 'admin';
    const userName = sessionStorage.getItem('fb_user_name') || 'Staff';

    // List of branches that are NOT the current branch
    const availableBranches = useMemo(() => {
        const list = [{ id: 'main', name: 'Main Branch', city: 'Headquarters' }, ...branches];
        return list.filter(b => b.id !== userBranchId);
    }, [branches, userBranchId]);

    const handleAddItem = () => {
        if (!selectedMaterialId || !transferQty || parseFloat(transferQty) <= 0) {
            showToast('Select an ingredient and enter a positive quantity.', 'error');
            return;
        }

        const material = rawMaterials.find(m => m.id === selectedMaterialId);
        if (!material) return;

        const currentSourceStock = material.stock?.[userBranchId] || 0;
        const qtyVal = parseFloat(transferQty);

        if (qtyVal > currentSourceStock) {
            showToast(`Insufficient stock! ${material.name} only has ${currentSourceStock} ${material.baseUnit} available.`, 'error');
            return;
        }

        if (selectedItems.some(item => item.materialId === selectedMaterialId)) {
            showToast('Ingredient already added to transfer sheet.', 'info');
            return;
        }

        setSelectedItems([...selectedItems, {
            materialId: selectedMaterialId,
            name: material.name,
            qty: qtyVal,
            baseUnit: material.baseUnit
        }]);

        setSelectedMaterialId('');
        setTransferQty('');
    };

    const handleRemoveItem = (id) => {
        setSelectedItems(selectedItems.filter(item => item.materialId !== id));
    };

    const handleInitiateTransfer = async () => {
        if (!targetBranchId) {
            showToast('Please select a destination branch.', 'error');
            return;
        }

        if (selectedItems.length === 0) {
            showToast('No ingredients added to the transfer.', 'error');
            return;
        }

        const targetBranch = availableBranches.find(b => b.id === targetBranchId);
        if (!targetBranch) return;

        try {
            await addDocument({
                sourceBranchId: userBranchId,
                sourceBranchName: userBranchName,
                targetBranchId: targetBranchId,
                targetBranchName: targetBranch.name,
                items: selectedItems,
                status: 'PENDING',
                initiatedBy: userName,
                createdAt: new Date().toISOString(),
                companyId: sessionStorage.getItem('fb_user_company_id')
            });

            showToast('Stock transfer sheet filed! Inbound approval pending.', 'success');
            setShowForm(false);
            setSelectedItems([]);
            setTargetBranchId('');
        } catch (err) {
            showToast('Failed to file transfer: ' + err.message, 'error');
        }
    };

    // Filter transfers: 
    // - Outbound (initiated from here)
    // - Inbound (bound for here)
    const outboundTransfers = useMemo(() => {
        return transfers.filter(t => t.sourceBranchId === userBranchId)
                        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }, [transfers, userBranchId]);

    const inboundTransfers = useMemo(() => {
        return transfers.filter(t => t.targetBranchId === userBranchId)
                        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }, [transfers, userBranchId]);

    const handleApproveInbound = async (transfer) => {
        showConfirm({
            title: 'Accept Branch Stock Inbound',
            message: `Accept this stock transfer from ${transfer.sourceBranchName}? This will adjust inventory in both branches.`,
            onConfirm: async () => {
                try {
                    // Update database for each item in the transfer
                    for (const item of transfer.items) {
                        const material = rawMaterials.find(m => m.id === item.materialId);
                        if (material) {
                            const sourceStock = material.stock?.[transfer.sourceBranchId] || 0;
                            const targetStock = material.stock?.[transfer.targetBranchId] || 0;

                            const newSourceQty = Math.max(0, sourceStock - item.qty);
                            const newTargetQty = targetStock + item.qty;

                            const updatedStocks = {
                                ...(material.stock || {}),
                                [transfer.sourceBranchId]: newSourceQty,
                                [transfer.targetBranchId]: newTargetQty
                            };

                            // Update stock for raw material document
                            await updateMaterial(material.id, { stock: updatedStocks });

                            // Ledger Entry for Source (Outbound)
                            await addLedger({
                                branchId: transfer.sourceBranchId,
                                materialId: item.materialId,
                                txnType: 'TRANSFER_OUT',
                                qtyChange: -item.qty,
                                runningStock: newSourceQty,
                                referenceId: transfer.id,
                                notes: `Outbound branch transfer to ${transfer.targetBranchName}`
                            });

                            // Ledger Entry for Target (Inbound)
                            await addLedger({
                                branchId: transfer.targetBranchId,
                                materialId: item.materialId,
                                txnType: 'TRANSFER_IN',
                                qtyChange: item.qty,
                                runningStock: newTargetQty,
                                referenceId: transfer.id,
                                notes: `Inbound branch transfer from ${transfer.sourceBranchName}`
                            });
                        }
                    }

                    // Update Transfer Status
                    await updateDocument(transfer.id, {
                        status: 'APPROVED',
                        approvedBy: userName,
                        approvedAt: new Date().toISOString()
                    });

                    showToast('Branch stock inbound accepted!', 'success');
                } catch (err) {
                    showToast('Acceptance failed: ' + err.message, 'error');
                }
            }
        });
    };

    const handleRejectInbound = async (id) => {
        showConfirm({
            title: 'Reject Branch Transfer',
            message: 'Reject this stock transfer request? No inventory changes will occur.',
            onConfirm: async () => {
                try {
                    await updateDocument(id, {
                        status: 'REJECTED',
                        approvedBy: userName,
                        approvedAt: new Date().toISOString()
                    });
                    showToast('Transfer request rejected.', 'info');
                } catch (err) {
                    showToast('Rejection failed: ' + err.message, 'error');
                }
            }
        });
    };

    return (
        <div className="page active" id="page-branch-transfers">
            <div className="pg-header">
                <div>
                    <h1 className="pg-title">🚚 Branch Inventory Transfers</h1>
                    <p className="pg-sub">Initiate and approve raw material stock shipments between central warehouse and store branches.</p>
                </div>
                <div className="pg-actions">
                    <button className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
                        <ArrowRightLeft size={16} /> {showForm ? 'View Transfers Logs' : 'New Transfer Shipment'}
                    </button>
                </div>
            </div>

            {showForm ? (
                <div className="form-card" style={{ background: 'white', padding: '2rem', borderRadius: '16px', border: '1px solid var(--border)' }}>
                    <h3 style={{ marginBottom: '1.5rem', fontWeight: 800 }}>🚚 Ship Stock to Branch</h3>
                    
                    <div className="f-row2" style={{ width: '50%', marginBottom: '1.5rem' }}>
                        <div className="f-group">
                            <label>Destination Branch *</label>
                            <select value={targetBranchId} onChange={e => setTargetBranchId(e.target.value)} required>
                                <option value="">-- Choose Branch --</option>
                                {availableBranches.map(b => (
                                    <option key={b.id} value={b.id}>{b.name} ({b.city})</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Stock add strip */}
                    <div style={{ background: '#f8fafc', padding: '1rem 1.25rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: '1rem', alignItems: 'end' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, marginBottom: '6px', color: 'var(--muted)' }}>Select Ingredient</label>
                                <select value={selectedMaterialId} onChange={e => setSelectedMaterialId(e.target.value)}>
                                    <option value="">-- Choose Ingredient --</option>
                                    {rawMaterials.map(m => (
                                        <option key={m.id} value={m.id}>{m.name} ({m.baseUnit}) - Stock: {m.stock?.[userBranchId] || 0}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, marginBottom: '6px', color: 'var(--muted)' }}>Transfer Qty</label>
                                <input type="number" step="0.001" value={transferQty} onChange={e => setTransferQty(e.target.value)} placeholder="0.00" />
                            </div>
                            <button type="button" className="btn btn-primary" onClick={handleAddItem} style={{ height: '40px' }}>Add to List</button>
                        </div>
                    </div>

                    {/* Transfer list table */}
                    <div style={{ marginBottom: '2rem' }}>
                        <h4 style={{ marginBottom: '0.5rem' }}>Items in Shipment</h4>
                        <table className="data-table" style={{ border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
                            <thead>
                                <tr style={{ background: '#f8fafc' }}>
                                    <th>Ingredient</th>
                                    <th>Quantity</th>
                                    <th>Unit</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {selectedItems.length === 0 ? (
                                    <tr>
                                        <td colSpan="4" style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>No items in transfer checklist.</td>
                                    </tr>
                                ) : (
                                    selectedItems.map(item => (
                                        <tr key={item.materialId}>
                                            <td style={{ fontWeight: 700 }}>{item.name}</td>
                                            <td style={{ fontWeight: 800, color: 'var(--accent)' }}>{item.qty}</td>
                                            <td>{item.baseUnit}</td>
                                            <td>
                                                <button className="btn btn-ghost btn-sm" onClick={() => handleRemoveItem(item.materialId)} style={{ color: '#ef4444' }}><Trash2 size={14} /></button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                        <button className="btn btn-outline" onClick={() => { setShowForm(false); setSelectedItems([]); }}>Cancel</button>
                        <button className="btn btn-primary" onClick={handleInitiateTransfer}>Dispatch Shipment</button>
                    </div>
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    {/* Inbound Transfers (Awaiting Approval) */}
                    <div className="table-card" style={{ background: 'white', borderRadius: '16px', border: '1px solid var(--border)' }}>
                        <div className="tc-header" style={{ padding: '1rem 1.25rem', background: '#f0fdf4', color: '#166534', fontWeight: 800 }}>
                            📥 Inbound Transfers (Awaiting Inbound Manager Acceptance)
                        </div>
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Shipped From</th>
                                    <th>Items Count</th>
                                    <th>Initiated By</th>
                                    <th>Details</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {inboundTransfers.filter(t => t.status === 'PENDING').length === 0 ? (
                                    <tr>
                                        <td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>No pending inbound branch transfers.</td>
                                    </tr>
                                ) : (
                                    inboundTransfers.filter(t => t.status === 'PENDING').map(t => (
                                        <tr key={t.id}>
                                            <td>{new Date(t.createdAt).toLocaleDateString()}</td>
                                            <td style={{ fontWeight: 700 }}>{t.sourceBranchName}</td>
                                            <td>{t.items?.length || 0} items</td>
                                            <td>{t.initiatedBy}</td>
                                            <td style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                                                {t.items?.map(it => `${it.name} (${it.qty} ${it.baseUnit})`).join(', ')}
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                    <button className="btn btn-ghost btn-sm" onClick={() => handleApproveInbound(t)} style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '3px' }}><CheckCircle size={14} /> Accept</button>
                                                    <button className="btn btn-ghost btn-sm" onClick={() => handleRejectInbound(t.id)} style={{ color: '#ef4444', display: 'flex', alignItems: 'center', gap: '3px' }}><XCircle size={14} /> Reject</button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* General Logs */}
                    <div className="table-card" style={{ background: 'white', borderRadius: '16px', border: '1px solid var(--border)' }}>
                        <div className="tc-header" style={{ padding: '1.25rem' }}>
                            <span className="tc-title">Outbound Shipments & Historical Logs</span>
                        </div>
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Direction</th>
                                    <th>Branch Partner</th>
                                    <th>Items</th>
                                    <th>Status</th>
                                    <th>Auditor</th>
                                </tr>
                            </thead>
                            <tbody>
                                {transfers.length === 0 ? (
                                    <tr>
                                        <td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>No historical branch transfer logs.</td>
                                    </tr>
                                ) : (
                                    transfers.map(t => {
                                        const isOutbound = t.sourceBranchId === userBranchId;
                                        return (
                                            <tr key={t.id}>
                                                <td style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>{new Date(t.createdAt).toLocaleDateString()}</td>
                                                <td style={{ fontWeight: 700 }}>
                                                    {isOutbound ? (
                                                        <span style={{ color: '#ef4444' }}>Outbound ↗</span>
                                                    ) : (
                                                        <span style={{ color: '#10b981' }}>Inbound ↙</span>
                                                    )}
                                                </td>
                                                <td>{isOutbound ? t.targetBranchName : t.sourceBranchName}</td>
                                                <td style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                                                    {t.items?.map(it => `${it.name} (${it.qty} ${it.baseUnit})`).join(', ')}
                                                </td>
                                                <td>
                                                    {t.status === 'PENDING' && <span className="status-badge pending">Pending</span>}
                                                    {t.status === 'APPROVED' && <span className="status-badge paid">Delivered</span>}
                                                    {t.status === 'REJECTED' && <span className="status-badge cancel">Rejected</span>}
                                                </td>
                                                <td>{t.approvedBy || t.initiatedBy}</td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
