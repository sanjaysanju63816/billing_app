import React, { useState, useMemo } from 'react';
import { useFirestore } from '../hooks/useFirestore';
import { useDevice } from '../context/DeviceContext';
import { Search, Filter, ArrowUpRight, ArrowDownLeft, RefreshCcw } from 'lucide-react';

export default function StockLedger() {
    const { docs: rawMaterials } = useFirestore('raw_materials');
    const { docs: ledger, loading } = useFirestore('stock_ledger');
    const { isMobile } = useDevice();

    const [searchTerm, setSearchTerm] = useState('');
    const [filterType, setFilterType] = useState('all');
    const [selectedMaterialId, setSelectedMaterialId] = useState('all');

    const userBranchId = sessionStorage.getItem('fb_user_branch_id') || 'main';
    const userBranchName = sessionStorage.getItem('fb_user_station') || 'Main Branch';
    const userRole = sessionStorage.getItem('fb_user_role') || 'admin';

    // Filters implementation
    const filteredLedger = useMemo(() => {
        // Sort ledger entries by date/timestamp descending
        const sorted = [...ledger].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        
        return sorted.filter(entry => {
            // Role & Branch restriction
            const matchesBranch = userRole === 'owner' || entry.branchId === userBranchId;
            
            // Search filter (notes or referenceId)
            const matchesSearch = entry.notes?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                  entry.referenceId?.toLowerCase().includes(searchTerm.toLowerCase());
            
            // Type filter
            const matchesType = filterType === 'all' || entry.txnType === filterType;
            
            // Material filter
            const matchesMaterial = selectedMaterialId === 'all' || entry.materialId === selectedMaterialId;

            return matchesBranch && matchesSearch && matchesType && matchesMaterial;
        });
    }, [ledger, searchTerm, filterType, selectedMaterialId, userRole, userBranchId]);

    const getMaterialName = (id) => {
        return rawMaterials.find(m => m.id === id)?.name || 'Unknown Ingredient';
    };

    const getTxnBadgeColor = (type) => {
        switch (type) {
            case 'PURCHASE':
            case 'PRODUCTION_IN':
            case 'TRANSFER_IN':
                return { bg: '#e6fffa', text: '#00a389', label: 'IN' };
            case 'SALE_CONSUMPTION':
            case 'WASTAGE':
            case 'TRANSFER_OUT':
            case 'PRODUCTION_OUT':
                return { bg: '#fff5f5', text: '#e53e3e', label: 'OUT' };
            case 'ADJUSTMENT':
            default:
                return { bg: '#edf2f7', text: '#4a5568', label: 'ADJ' };
        }
    };

    return (
        <div className="page active" id="page-stock-ledger">
            <div className="pg-header">
                <div>
                    <h1 className="pg-title">📜 Stock Transaction Ledger</h1>
                    <p className="pg-sub">Historical audit trail of all raw material movements and adjustments in <strong>{userBranchName}</strong></p>
                </div>
            </div>

            {/* Filter Bar */}
            <div className="table-card" style={{ background: 'white', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border)', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div className="search-bar-premium" style={{ flex: 1, minWidth: '240px', display: 'flex', alignItems: 'center', background: '#f8fafc', padding: '6px 12px', borderRadius: '100px', border: '1px solid var(--border)' }}>
                        <Search size={16} style={{ color: 'var(--muted)', marginRight: '8px' }} />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            placeholder="Search ledger by note or Ref ID..."
                            style={{ background: 'none', border: 'none', outline: 'none', width: '100%' }}
                        />
                    </div>

                    <select
                        value={filterType}
                        onChange={e => setFilterType(e.target.value)}
                        style={{ padding: '8px 16px', borderRadius: '100px', border: '1px solid var(--border)', background: '#f8fafc' }}
                    >
                        <option value="all">All Movements</option>
                        <option value="PURCHASE">🛒 Purchase Receipt</option>
                        <option value="SALE_CONSUMPTION">⚡ Billing Consumption</option>
                        <option value="WASTAGE">🗑 Wastage / Spoilage</option>
                        <option value="ADJUSTMENT">🔧 Manual Adjustment</option>
                        <option value="PRODUCTION_IN">🏭 Production Increment</option>
                        <option value="PRODUCTION_OUT">🏭 Production Usage</option>
                        <option value="TRANSFER_IN">🚚 Transfer Inbound</option>
                        <option value="TRANSFER_OUT">🚚 Transfer Outbound</option>
                    </select>

                    <select
                        value={selectedMaterialId}
                        onChange={e => setSelectedMaterialId(e.target.value)}
                        style={{ padding: '8px 16px', borderRadius: '100px', border: '1px solid var(--border)', background: '#f8fafc', maxWidth: '240px' }}
                    >
                        <option value="all">All Ingredients</option>
                        {rawMaterials.map(m => (
                            <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Ledger Table */}
            <div className="table-card" style={{ background: 'white', borderRadius: '16px', border: '1px solid var(--border)' }}>
                <table className="data-table">
                    <thead>
                        <tr>
                            <th>Date / Time</th>
                            <th>Reference ID</th>
                            <th>Ingredient</th>
                            <th>Movement Type</th>
                            <th>Qty Change</th>
                            <th>Running Stock</th>
                            <th>Notes</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr>
                                <td colSpan="7" style={{ textAlign: 'center', padding: '2rem' }}>
                                    Loading transaction history...
                                </td>
                            </tr>
                        ) : filteredLedger.length === 0 ? (
                            <tr>
                                <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>
                                    No stock transaction records found.
                                </td>
                            </tr>
                        ) : (
                            filteredLedger.map(entry => {
                                const badge = getTxnBadgeColor(entry.txnType);
                                const dateStr = entry.createdAt ? new Date(entry.createdAt).toLocaleString() : 'Just now';
                                const changeVal = parseFloat(entry.qtyChange) || 0;
                                const changeLabel = changeVal > 0 ? `+${changeVal.toFixed(3)}` : changeVal.toFixed(3);

                                return (
                                    <tr key={entry.id}>
                                        <td style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>{dateStr}</td>
                                        <td style={{ fontWeight: 800 }}>{entry.referenceId || '-'}</td>
                                        <td style={{ fontWeight: 700 }}>{getMaterialName(entry.materialId)}</td>
                                        <td>
                                            <span style={{ 
                                                fontSize: '0.7rem', 
                                                fontWeight: 800, 
                                                padding: '4px 10px', 
                                                borderRadius: '100px', 
                                                background: badge.bg, 
                                                color: badge.text,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '4px'
                                            }}>
                                                {changeVal > 0 ? <ArrowUpRight size={12} /> : <ArrowDownLeft size={12} />}
                                                {entry.txnType.replace('_', ' ')}
                                            </span>
                                        </td>
                                        <td style={{ fontWeight: 800, color: changeVal > 0 ? '#10b981' : '#ef4444' }}>
                                            {changeLabel}
                                        </td>
                                        <td style={{ fontWeight: 700 }}>
                                            {parseFloat(entry.runningStock || 0).toFixed(3)}
                                        </td>
                                        <td style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>{entry.notes || 'System transaction'}</td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
