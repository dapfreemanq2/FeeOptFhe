import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface FeeData {
  id: string;
  name: string;
  encryptedFee: string;
  speed: number;
  security: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

interface SwapAnalysis {
  optimalRoute: number;
  totalFee: number;
  estimatedTime: number;
  reliability: number;
  securityScore: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [feeData, setFeeData] = useState<FeeData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingFee, setCreatingFee] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newFeeData, setNewFeeData] = useState({ name: "", fee: "", speed: "", security: "" });
  const [selectedFee, setSelectedFee] = useState<FeeData | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({ totalBridges: 0, verifiedCount: 0, avgSpeed: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        console.log('Initializing FHEVM...');
        await initialize();
        console.log('FHEVM initialized');
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setFeeData([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const feesList: FeeData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          feesList.push({
            id: businessId,
            name: businessData.name,
            encryptedFee: businessId,
            speed: Number(businessData.publicValue1) || 0,
            security: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setFeeData(feesList);
      calculateStats(feesList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setFeeData([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateStats = (data: FeeData[]) => {
    const totalBridges = data.length;
    const verifiedCount = data.filter(d => d.isVerified).length;
    const avgSpeed = data.length > 0 
      ? data.reduce((sum, d) => sum + d.speed, 0) / data.length 
      : 0;
    
    setStats({ totalBridges, verifiedCount, avgSpeed });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createFee = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingFee(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating fee with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const feeValue = parseInt(newFeeData.fee) || 0;
      const businessId = `bridge-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, feeValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newFeeData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newFeeData.speed) || 0,
        parseInt(newFeeData.security) || 0,
        "Cross-chain Bridge Fee"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Fee created!" });
      addToHistory(`Created bridge: ${newFeeData.name}`);
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewFeeData({ name: "", fee: "", speed: "", security: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingFee(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      addToHistory(`Decrypted fee: ${clearValue}`);
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const analyzeSwap = (fees: FeeData[]): SwapAnalysis => {
    const optimalRoute = fees.reduce((minIdx, fee, idx) => 
      (fee.decryptedValue || 9999) < (fees[minIdx].decryptedValue || 9999) ? idx : minIdx, 0
    );
    
    const totalFee = fees.reduce((sum, fee) => sum + (fee.decryptedValue || 0), 0);
    const avgSpeed = fees.length > 0 ? fees.reduce((sum, fee) => sum + fee.speed, 0) / fees.length : 0;
    const avgSecurity = fees.length > 0 ? fees.reduce((sum, fee) => sum + fee.security, 0) / fees.length : 0;
    
    return {
      optimalRoute,
      totalFee,
      estimatedTime: 1000 / avgSpeed,
      reliability: avgSpeed * 0.7 + avgSecurity * 0.3,
      securityScore: avgSecurity
    };
  };

  const addToHistory = (action: string) => {
    setUserHistory(prev => [`${new Date().toLocaleTimeString()}: ${action}`, ...prev.slice(0, 9)]);
  };

  const handleIsAvailable = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        addToHistory("Checked contract availability");
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Contract not available" 
      });
    }
    setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
  };

  const filteredData = feeData.filter(fee => 
    fee.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    fee.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const paginatedData = filteredData.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Fee Optimizer...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FeeOptFhe</h1>
          <p>Confidential Cross-chain Swap Fee Optimizer</p>
        </div>
        
        <div className="header-actions">
          <div className="search-box">
            <input 
              type="text" 
              placeholder="Search bridges..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + Add Bridge
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to enable FHE encryption/decryption
            </div>
            <button className="banner-close" onClick={() => setShowConnectPrompt(false)}>
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Required</h3>
              <p>Connect wallet to:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Encrypt Data</h4>
                    <p>Use FHE to encrypt swap fees</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Decrypt & Verify</h4>
                    <p>Decrypt and verify on-chain data</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="dashboard-grid">
        <div className="stats-panel">
          <h3>Bridge Statistics</h3>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-value">{stats.totalBridges}</div>
              <div className="stat-label">Total Bridges</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.verifiedCount}</div>
              <div className="stat-label">Verified</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.avgSpeed.toFixed(1)}</div>
              <div className="stat-label">Avg Speed</div>
            </div>
          </div>
        </div>
        
        <div className="fhe-panel">
          <h3>FHE Process</h3>
          <div className="fhe-flow">
            <div className="flow-step">
              <div className="step-icon">🔐</div>
              <div className="step-text">Fee Encryption</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">🔍</div>
              <div className="step-text">On-chain Storage</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">🔓</div>
              <div className="step-text">Offline Decrypt</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">✅</div>
              <div className="step-text">On-chain Verify</div>
            </div>
          </div>
          <button onClick={handleIsAvailable} className="check-btn">Check Contract</button>
        </div>
        
        <div className="history-panel">
          <h3>User History</h3>
          <div className="history-list">
            {userHistory.length === 0 ? (
              <p className="no-history">No actions yet</p>
            ) : (
              userHistory.map((action, idx) => (
                <div key={idx} className="history-item">
                  {action}
                </div>
              ))
            )}
          </div>
        </div>
        
        <div className="chart-panel">
          <h3>Fee Analysis</h3>
          <div className="chart-container">
            {feeData.length > 0 ? (
              <div className="bar-chart">
                {feeData.slice(0, 5).map((fee, idx) => (
                  <div key={idx} className="chart-bar-wrapper">
                    <div className="chart-bar-label">{fee.name}</div>
                    <div className="chart-bar-bg">
                      <div 
                        className="chart-bar-fill" 
                        style={{ 
                          width: `${Math.min(100, (fee.decryptedValue || fee.speed * 10) || 10)}%`,
                          backgroundColor: fee.isVerified ? '#00ff88' : '#ff0088'
                        }}
                      >
                        <span className="bar-value">
                          {fee.isVerified ? fee.decryptedValue : '🔒'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="no-data">No data to display</p>
            )}
          </div>
        </div>
      </div>
      
      <div className="bridges-section">
        <div className="section-header">
          <h2>Cross-chain Bridges</h2>
          <div className="header-actions">
            <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>
        
        {!isConnected && (
          <div className="view-only-notice">
            <div className="notice-icon">👀</div>
            <div className="notice-content">
              <h4>View Only Mode</h4>
              <p>Connect wallet to enable FHE features</p>
            </div>
          </div>
        )}
        
        <div className="bridges-list">
          {feeData.length === 0 ? (
            <div className="no-bridges">
              <p>No bridge data found</p>
              <button className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`} onClick={handleCreateClick}>
                {!isConnected ? "Connect Wallet" : "Add First Bridge"}
              </button>
            </div>
          ) : paginatedData.map((bridge, index) => (
            <div className="bridge-card" key={index} onClick={() => setSelectedFee(bridge)}>
              <div className="bridge-header">
                <div className="bridge-name">{bridge.name}</div>
                <div className={`bridge-status ${bridge.isVerified ? 'verified' : 'encrypted'}`}>
                  {bridge.isVerified ? '✅ Verified' : '🔐 Encrypted'}
                </div>
              </div>
              <div className="bridge-details">
                <div className="detail">
                  <span>Speed:</span>
                  <strong>{bridge.speed}/10</strong>
                </div>
                <div className="detail">
                  <span>Security:</span>
                  <strong>{bridge.security}/10</strong>
                </div>
                <div className="detail">
                  <span>Fee:</span>
                  <strong>
                    {bridge.isVerified ? 
                      `${bridge.decryptedValue}` : 
                      '🔒 FHE Encrypted'
                    }
                  </strong>
                </div>
              </div>
              <div className="bridge-footer">
                <span className="bridge-creator">{bridge.creator.substring(0, 6)}...{bridge.creator.substring(38)}</span>
                <button 
                  className={`decrypt-btn ${bridge.isVerified ? 'verified' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDecryptClick(bridge.id).then(value => {
                      if (value !== null) {
                        setSelectedFee({...bridge, decryptedValue: value});
                      }
                    });
                  }}
                  disabled={!isConnected || isDecrypting}
                >
                  {bridge.isVerified ? 'Verified' : 'Decrypt'}
                </button>
              </div>
            </div>
          ))}
        </div>
        
        {filteredData.length > itemsPerPage && (
          <div className="pagination">
            <button 
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
            >
              Previous
            </button>
            <span>Page {currentPage} of {Math.ceil(filteredData.length / itemsPerPage)}</span>
            <button 
              onClick={() => setCurrentPage(p => Math.min(Math.ceil(filteredData.length / itemsPerPage), p + 1))}
              disabled={currentPage === Math.ceil(filteredData.length / itemsPerPage)}
            >
              Next
            </button>
          </div>
        )}
      </div>
      
      {showCreateModal && (
        <ModalCreateFee 
          onSubmit={createFee} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingFee} 
          feeData={newFeeData} 
          setFeeData={setNewFeeData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedFee && (
        <FeeDetailModal 
          fee={selectedFee} 
          onClose={() => { 
            setSelectedFee(null); 
            setDecryptedValue(null); 
          }} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedFee.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateFee: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  feeData: any;
  setFeeData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, feeData, setFeeData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'fee') {
      const intValue = value.replace(/[^\d]/g, '');
      setFeeData({ ...feeData, [name]: intValue });
    } else {
      setFeeData({ ...feeData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-fee-modal">
        <div className="modal-header">
          <h2>Add Bridge Fee</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>Fee will be encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Bridge Name *</label>
            <input 
              type="text" 
              name="name" 
              value={feeData.name} 
              onChange={handleChange} 
              placeholder="Enter bridge name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Fee Value (Integer) *</label>
            <input 
              type="number" 
              name="fee" 
              value={feeData.fee} 
              onChange={handleChange} 
              placeholder="Enter fee..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Speed (1-10) *</label>
            <input 
              type="number" 
              min="1" 
              max="10" 
              name="speed" 
              value={feeData.speed} 
              onChange={handleChange} 
              placeholder="Enter speed..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Security (1-10) *</label>
            <input 
              type="number" 
              min="1" 
              max="10" 
              name="security" 
              value={feeData.security} 
              onChange={handleChange} 
              placeholder="Enter security..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !feeData.name || !feeData.fee || !feeData.speed || !feeData.security} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Add Bridge"}
          </button>
        </div>
      </div>
    </div>
  );
};

const FeeDetailModal: React.FC<{
  fee: FeeData;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ fee, onClose, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    await decryptData();
  };

  return (
    <div className="modal-overlay">
      <div className="fee-detail-modal">
        <div className="modal-header">
          <h2>Bridge Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fee-info">
            <div className="info-item">
              <span>Bridge Name:</span>
              <strong>{fee.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{fee.creator.substring(0, 6)}...{fee.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(fee.timestamp * 1000).toLocaleString()}</strong>
            </div>
            <div className="info-item">
              <span>Speed:</span>
              <strong>{fee.speed}/10</strong>
            </div>
            <div className="info-item">
              <span>Security:</span>
              <strong>{fee.security}/10</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Fee Data</h3>
            
            <div className="data-row">
              <div className="data-label">Fee Value:</div>
              <div className="data-value">
                {fee.isVerified ? 
                  `${fee.decryptedValue}` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button className="decrypt-btn disabled" title="Connect wallet to decrypt">
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button className="decrypt-btn disabled" title="FHEVM initializing...">
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${fee.isVerified ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? "🔓 Verifying..." : fee.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Encryption</strong>
                <p>Fee is encrypted on-chain. Decrypt to reveal actual value.</p>
              </div>
            </div>
          </div>
          
          {fee.isVerified && fee.decryptedValue && (
            <div className="analysis-section">
              <h3>Swap Analysis</h3>
              <div className="swap-metrics">
                <div className="metric">
                  <span>Optimal Route</span>
                  <strong>{fee.decryptedValue < 50 ? "Recommended" : "Alternative"}</strong>
                </div>
                <div className="metric">
                  <span>Estimated Time</span>
                  <strong>{Math.round(1000 / fee.speed)}s</strong>
                </div>
                <div className="metric">
                  <span>Reliability</span>
                  <strong>{Math.round(fee.speed * 0.7 + fee.security * 0.3)}%</strong>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
        </div>
      </div>
    </div>
  );
};

export default App;