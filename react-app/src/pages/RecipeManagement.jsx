import React, { useState, useMemo } from 'react';
import { useFirestore } from '../hooks/useFirestore';
import { useMessaging } from '../context/MessagingContext';
import { Plus, Trash2, Edit3, Save, Info, BookOpen, Layers } from 'lucide-react';

export default function RecipeManagement() {
    const { showToast, showConfirm } = useMessaging();
    const { docs: products, loading: productsLoading } = useFirestore('products');
    const { docs: rawMaterials, loading: materialsLoading } = useFirestore('raw_materials');
    const { docs: recipes, loading: recipesLoading, addDocument, updateDocument } = useFirestore('recipes');

    const [selectedProductId, setSelectedProductId] = useState('');
    const [recipeVersion, setRecipeVersion] = useState('v1.0');
    
    // In-memory array of ingredients for the currently editing recipe
    const [recipeIngredients, setRecipeIngredients] = useState([]);
    
    // Add Ingredient form state
    const [selectedMaterialId, setSelectedMaterialId] = useState('');
    const [consumptionQty, setConsumptionQty] = useState('');
    const [wastagePct, setWastagePct] = useState('0');

    // Load recipe when product changes
    const activeRecipe = useMemo(() => {
        if (!selectedProductId) return null;
        return recipes.find(r => r.menuItemId === selectedProductId && r.isActive === true) || null;
    }, [selectedProductId, recipes]);

    // Track when user selects a product, pull existing recipe ingredients
    const handleProductSelect = (productId) => {
        setSelectedProductId(productId);
        const existing = recipes.find(r => r.menuItemId === productId && r.isActive === true);
        if (existing) {
            setRecipeIngredients(existing.ingredients || []);
            setRecipeVersion(existing.version || 'v1.0');
        } else {
            setRecipeIngredients([]);
            setRecipeVersion('v1.0');
        }
    };

    const handleAddIngredient = () => {
        if (!selectedMaterialId || !consumptionQty || parseFloat(consumptionQty) <= 0) {
            showToast('Please select an ingredient and enter a valid quantity.', 'error');
            return;
        }

        const material = rawMaterials.find(m => m.id === selectedMaterialId);
        if (!material) return;

        // Check if ingredient already exists in recipe
        if (recipeIngredients.some(ri => ri.materialId === selectedMaterialId)) {
            showToast('Ingredient already added. Edit the quantity instead.', 'info');
            return;
        }

        const newIng = {
            materialId: selectedMaterialId,
            name: material.name,
            qty: parseFloat(consumptionQty),
            wastagePct: parseFloat(wastagePct) || 0,
            baseUnit: material.baseUnit
        };

        setRecipeIngredients([...recipeIngredients, newIng]);
        setSelectedMaterialId('');
        setConsumptionQty('');
        setWastagePct('0');
    };

    const handleRemoveIngredient = (materialId) => {
        setRecipeIngredients(recipeIngredients.filter(ri => ri.materialId !== materialId));
    };

    const handleSaveRecipe = async () => {
        if (!selectedProductId) {
            showToast('Please select a menu product first.', 'error');
            return;
        }

        if (recipeIngredients.length === 0) {
            showToast('Cannot save an empty recipe. Please add ingredients.', 'error');
            return;
        }

        const payload = {
            menuItemId: selectedProductId,
            version: recipeVersion,
            isActive: true,
            ingredients: recipeIngredients,
            companyId: sessionStorage.getItem('fb_user_company_id'),
            updatedAt: new Date().toISOString()
        };

        try {
            if (activeRecipe) {
                // Update existing active recipe
                await updateDocument(activeRecipe.id, payload);
                showToast('Recipe formula updated successfully!', 'success');
            } else {
                // Create new recipe
                await addDocument(payload);
                showToast('New recipe formula saved successfully!', 'success');
            }
        } catch (err) {
            showToast('Failed to save recipe: ' + err.message, 'error');
        }
    };

    const selectedProduct = useMemo(() => {
        return products.find(p => p.id === selectedProductId) || null;
    }, [selectedProductId, products]);

    const activeRawMaterials = useMemo(() => {
        return rawMaterials.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }, [rawMaterials]);

    const loading = productsLoading || materialsLoading || recipesLoading;

    if (loading) {
        return <div className="page active" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>Loading Recipe Formulas...</div>;
    }

    return (
        <div className="page active" id="page-recipes">
            <div className="pg-header">
                <div>
                    <h1 className="pg-title">🧪 Menu Recipe Management</h1>
                    <p className="pg-sub">Link menu items to raw material ingredients for automated, real-time inventory adjustments.</p>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '1.5rem', minHeight: '500px' }}>
                
                {/* Left: Product Selector */}
                <div className="table-card" style={{ background: 'white', borderRadius: '16px', border: '1px solid var(--border)', padding: '1.25rem', height: 'fit-content' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--ink)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <BookOpen size={16} /> Choose Menu Product
                    </div>
                    
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '500px', overflowY: 'auto' }}>
                        {products.map(p => {
                            const hasRecipe = recipes.some(r => r.menuItemId === p.id && r.isActive === true);
                            const isSelected = selectedProductId === p.id;
                            return (
                                <button
                                    key={p.id}
                                    onClick={() => handleProductSelect(p.id)}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        width: '100%',
                                        padding: '0.75rem 1rem',
                                        borderRadius: '10px',
                                        border: isSelected ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                                        background: isSelected ? 'var(--accent-light)' : 'transparent',
                                        color: isSelected ? 'var(--accent)' : 'var(--ink)',
                                        fontWeight: isSelected ? 800 : 600,
                                        fontSize: '0.85rem',
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        transition: 'all 0.15s'
                                    }}
                                >
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px' }}>{p.name}</span>
                                    {hasRecipe && (
                                        <span style={{ fontSize: '0.65rem', padding: '2px 6px', background: isSelected ? '#4f46e5' : '#d1fae5', color: isSelected ? 'white' : '#10b981', borderRadius: '100px', fontWeight: 700 }}>
                                            Formula
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Right: Recipe Editor */}
                <div className="table-card" style={{ background: 'white', borderRadius: '16px', border: '1px solid var(--border)', padding: '1.5rem' }}>
                    {selectedProduct ? (
                        <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
                                <div>
                                    <h2 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--ink)' }}>🛠 Recipe for {selectedProduct.name}</h2>
                                    <p style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Category: <span style={{ textTransform: 'capitalize' }}>{selectedProduct.cat}</span> | Price: ₹{selectedProduct.price}</p>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--muted)' }}>Version</span>
                                    <input
                                        type="text"
                                        value={recipeVersion}
                                        onChange={e => setRecipeVersion(e.target.value)}
                                        style={{ width: '80px', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontWeight: 700, textAlign: 'center' }}
                                    />
                                </div>
                            </div>

                            {/* Ingredient Inputs */}
                            <div style={{ background: '#f8fafc', padding: '1rem 1.25rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
                                <div style={{ fontWeight: 800, fontSize: '0.8rem', color: 'var(--muted)', textTransform: 'uppercase', marginBottom: '8px', letterSpacing: '0.05em' }}>Add Raw Material/Ingredient</div>
                                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: '1rem', alignItems: 'end' }}>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, marginBottom: '6px', color: 'var(--muted)' }}>Select Material</label>
                                        <select
                                            value={selectedMaterialId}
                                            onChange={e => setSelectedMaterialId(e.target.value)}
                                            style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'white' }}
                                        >
                                            <option value="">-- Choose Ingredient --</option>
                                            {activeRawMaterials.map(m => (
                                                <option key={m.id} value={m.id}>{m.name} ({m.baseUnit})</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, marginBottom: '6px', color: 'var(--muted)' }}>Qty Per Plate / Item</label>
                                        <input
                                            type="number"
                                            step="0.001"
                                            value={consumptionQty}
                                            onChange={e => setConsumptionQty(e.target.value)}
                                            placeholder="e.g. 0.150"
                                            style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', boxSizing: 'border-box' }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, marginBottom: '6px', color: 'var(--muted)' }}>Allow Wastage %</label>
                                        <input
                                            type="number"
                                            value={wastagePct}
                                            onChange={e => setWastagePct(e.target.value)}
                                            placeholder="0"
                                            style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', boxSizing: 'border-box' }}
                                        />
                                    </div>
                                    <button className="btn btn-primary" onClick={handleAddIngredient} style={{ height: '40px' }}>
                                        <Plus size={16} /> Add
                                    </button>
                                </div>
                            </div>

                            {/* Ingredients Grid */}
                            <div style={{ marginBottom: '2rem' }}>
                                <div style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--ink)', marginBottom: '0.75rem' }}>Formula Ingredients</div>
                                <table className="data-table" style={{ border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
                                    <thead>
                                        <tr style={{ background: '#f8fafc' }}>
                                            <th>Ingredient</th>
                                            <th>Qty Per Product</th>
                                            <th>Wastage %</th>
                                            <th>Gross Qty</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recipeIngredients.length === 0 ? (
                                            <tr>
                                                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--muted)' }}>
                                                    No ingredients added yet. Build the recipe by adding raw materials above.
                                                </td>
                                            </tr>
                                        ) : (
                                            recipeIngredients.map(ri => {
                                                const gross = ri.qty * (1 + (ri.wastagePct / 100));
                                                return (
                                                    <tr key={ri.materialId}>
                                                        <td style={{ fontWeight: 700 }}>{ri.name}</td>
                                                        <td>{ri.qty} {ri.baseUnit}</td>
                                                        <td>{ri.wastagePct}%</td>
                                                        <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{gross.toFixed(3)} {ri.baseUnit}</td>
                                                        <td>
                                                            <button
                                                                className="btn btn-ghost btn-sm"
                                                                onClick={() => handleRemoveIngredient(ri.materialId)}
                                                                style={{ padding: '6px', color: '#ef4444' }}
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border)', paddingTop: '1.5rem' }}>
                                <button className="btn btn-primary" onClick={handleSaveRecipe} style={{ padding: '0.8rem 2rem', gap: '8px' }}>
                                    <Save size={18} /> Save Recipe Formula
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '400px', color: 'var(--muted)' }}>
                            <Layers size={48} style={{ opacity: 0.3, marginBottom: '1rem' }} />
                            <h3>Choose a product from the list on the left to configure its recipe formula</h3>
                            <p style={{ fontSize: '0.85rem' }}>Link finished items to base raw materials for automation.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
