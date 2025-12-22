pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FeeOptFhe is ZamaEthereumConfig {
    
    struct FeeData {
        string bridgeName;              
        euint32 encryptedFee;           
        uint256 minAmount;              
        uint256 maxAmount;              
        string network;                 
        address creator;                
        uint256 timestamp;              
        uint32 decryptedFee;            
        bool isVerified;                
    }
    
    mapping(string => FeeData) public feeData;
    string[] public feeIds;
    
    event FeeDataCreated(string indexed feeId, address indexed creator);
    event DecryptionVerified(string indexed feeId, uint32 decryptedFee);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createFeeData(
        string calldata feeId,
        string calldata bridgeName,
        externalEuint32 encryptedFee,
        bytes calldata inputProof,
        uint256 minAmount,
        uint256 maxAmount,
        string calldata network
    ) external {
        require(bytes(feeData[feeId].bridgeName).length == 0, "Fee data already exists");
        require(FHE.isInitialized(FHE.fromExternal(encryptedFee, inputProof)), "Invalid encrypted input");
        
        feeData[feeId] = FeeData({
            bridgeName: bridgeName,
            encryptedFee: FHE.fromExternal(encryptedFee, inputProof),
            minAmount: minAmount,
            maxAmount: maxAmount,
            network: network,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedFee: 0,
            isVerified: false
        });
        
        FHE.allowThis(feeData[feeId].encryptedFee);
        FHE.makePubliclyDecryptable(feeData[feeId].encryptedFee);
        
        feeIds.push(feeId);
        emit FeeDataCreated(feeId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata feeId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(feeData[feeId].bridgeName).length > 0, "Fee data does not exist");
        require(!feeData[feeId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(feeData[feeId].encryptedFee);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        feeData[feeId].decryptedFee = decodedValue;
        feeData[feeId].isVerified = true;
        
        emit DecryptionVerified(feeId, decodedValue);
    }
    
    function getEncryptedFee(string calldata feeId) external view returns (euint32) {
        require(bytes(feeData[feeId].bridgeName).length > 0, "Fee data does not exist");
        return feeData[feeId].encryptedFee;
    }
    
    function getFeeData(string calldata feeId) external view returns (
        string memory bridgeName,
        uint256 minAmount,
        uint256 maxAmount,
        string memory network,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedFee
    ) {
        require(bytes(feeData[feeId].bridgeName).length > 0, "Fee data does not exist");
        FeeData storage data = feeData[feeId];
        
        return (
            data.bridgeName,
            data.minAmount,
            data.maxAmount,
            data.network,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedFee
        );
    }
    
    function getAllFeeIds() external view returns (string[] memory) {
        return feeIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}