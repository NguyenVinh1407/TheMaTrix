const fs = require('fs');
const axios = require('axios');
const { ethers } = require('ethers');
require('dotenv').config();
const ora = require("ora");
const chalk = require('chalk');
const { HttpsProxyAgent } = require('https-proxy-agent');

const RPC_URL = process.env.RPC_URL;

const ABI_ERC20 = [
  "function approve(address spender, uint256 amount) public returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
  "function decimals() view returns (uint8)"
];
const ABI_STAKE = ["function stake(uint256 _tokens) public"];

const TOKENS = {
  AUSD: { address: "0x78De28aABBD5198657B26A8dc9777f441551B477", decimals: 18, symbol: "AUSD" },
  VUSD: { address: "0xc14A8E2Fc341A97a57524000bF0F7F1bA4de4802", decimals: 9, symbol: "VUSD" },
  AZUSD: { address: "0x5966cd11aED7D68705C9692e74e5688C892cb162", decimals: 9, symbol: "AZUSD" },
  LVLUSD: { address: "0x8802b7bcF8EedCc9E1bA6C20E139bEe89dd98E83", decimals: 18, symbol: "LVLUSD" },
  USDe: { address: "0xf4BE938070f59764C85fAcE374F92A4670ff3877", decimals: 18, symbol: "USDe" },
  USD1: { address: "0x16a8A3624465224198d216b33E825BcC3B80abf7", decimals: 18, symbol: "USD1" },
  ATH: { address: "0x1428444Eacdc0Fd115dd4318FcE65B61Cd1ef399", decimals: 18, symbol: "ATH" },
  VIRTUAL: { address: "0xFF27D611ab162d7827bbbA59F140C1E7aE56e95C", decimals: 9, symbol: "VIRTUAL" },
  AI16Z: { address: "0x2d5a4f5634041f50180a25f26b2a8364452e3152", decimals: 9, symbol: "AI16Z" },
  VANA: { address: "0xBEbF4E25652e7F23CCdCCcaaCB32004501c4BfF8", decimals: 18, symbol: "VANA" },
  VANAUSD: { address: "0x46a6585a0Ad1750d37B4e6810EB59cBDf591Dc30", decimals: 18, symbol: "VANAUSD" },
  OG: { address: "0xFBBDAb7684A4Da0CFAE67C5c13fA73402008953e", decimals: 18, symbol: "OG" },
  OUSD: { address: "0xD23016Fd7154d9A6F2830Bfb4eA3F3106AAE0E88", decimals: 18, symbol: "OUSD" }
};

const CONTRACTS = {
  mintAUSD: "0x2cFDeE1d5f04dD235AEA47E1aD2fB66e3A61C13e",
  mintVUSD: "0x3dCACa90A714498624067948C092Dd0373f08265",
  mintAZUSD: "0xB0b53d8B4ef06F9Bbe5db624113C6A5D35bB7522",
  mintVANAUSD: "0xefbae3a68b17a61f21c7809edfa8aa3ca7b2546f",
  mintOUSD: "0x0b4301877a981e7808a8f4b6e277c376960c7641",
  stakeAUSD: "0x054de909723ECda2d119E31583D40a52a332f85c",
  stakeVUSD: "0x5bb9Fa02a3DCCDB4E9099b48e8Ba5841D2e59d51",
  stakeAZUSD: "0xf45Fde3F484C44CC35Bdc2A7fCA3DDDe0C8f252E",
  stakeLVLUSD: "0x5De3fBd40D4c3892914c3b67b5B529D776A1483A",
  stakeUSDe: "0x3988053b7c748023a1aE19a8ED4c1Bf217932bDB",
  stakeVANAUSD: "0x2608a88219bfb34519f635dd9ca2ae971539ca60",
  stakeUSD1: "0x7799841734Ac448b8634F1c1d7522Bc8887A7bB9",
  stakeOUSD: "0xf8f951da83dac732a2dcf207b644e493484047eb"
};

const MINT_TEMPLATES = {
  VUSD: "a6d67510{{amount}}",
  AZUSD: "a6d67510{{amount}}",
  VANAUSD: "a6d67510{{amount}}",
  OUSD: "a6d67510{{amount}}"
};

function log(msg, color = chalk.white) { console.log(color(msg)); }
const logSubSection = msg => log(`\n=> ${msg}`, chalk.blue.bold);
const logEndSubSection = (msg, ok = true) => log(ok ? `✔️ ${msg}` : `✖️ ${msg}`, ok ? chalk.green : chalk.red);
const logWarn = msg => log(` ${msg}`, chalk.yellow);
const logStep = msg => log(`- ${msg}`, chalk.cyan);
const logError = msg => log(`X ${msg}`, chalk.red);
const logSuccess = msg => log(`✓ ${msg}`, chalk.green);
const delay = ms => new Promise(res => setTimeout(res, ms));
function logDetail(msg) {
  console.log(chalk.gray(`   ${msg}`));
}


function createWalletWithProxy(privateKey, proxy) {
  const provider = new ethers.providers.JsonRpcProvider(RPC_URL);
  const wallet = new ethers.Wallet(privateKey, provider);

  const axiosInstance = axios.create();
  let proxyUsed = null;

  if (proxy) {
    axiosInstance.defaults.proxy = false;
    const agent = new HttpsProxyAgent(proxy);
    axiosInstance.defaults.httpsAgent = agent;
    proxyUsed = proxy;

    axiosInstance.get("https://api.ipify.org?format=json", { timeout: 8000 }).then(res => {
      console.log(`IP qua proxy: ${res.data.ip}`);
    }).catch(() => {
      console.log(` Không thể lấy IP từ proxy: ${proxy}`);
    });
  } else {
    axios.get("https://api.ipify.org?format=json").then(res => {
      console.log(`IP (no proxy): ${res.data.ip}`);
    }).catch(() => {
      console.log(` Không thể lấy IP`);
    });
  }

  return { wallet, axiosInstance, proxy: proxyUsed };
}

async function checkTokenBalance(wallet, token, label = "") {
  const contract = new ethers.Contract(token.address, ABI_ERC20, wallet);
  const bal = await contract.balanceOf(wallet.address);
  const formatted = ethers.utils.formatUnits(bal, token.decimals);
  if (label) console.log(chalk.gray(`- Số dư ${token.symbol} (${label}): ${formatted}`));
  return bal;
}

async function approveToken(wallet, token, spender, amount, action) {
  try {
    const feeData = await wallet.provider.getFeeData();
    const contract = new ethers.Contract(token.address, ABI_ERC20, wallet);
    const tx = await contract.approve(spender, amount, {
      maxFeePerGas: feeData.maxFeePerGas,
      maxPriorityFeePerGas: feeData.maxPriorityFeePerGas
    });
    console.log(chalk.gray(`→ Approve ${token.symbol} (${action}) TX: ${tx.hash}`));
    await tx.wait(1);
    return true;
  } catch (err) {
    logError(`X Lỗi approve ${token.symbol}: ${err.message}`);
    return false;
  }
}

function encodeMintData(amountBN, wallet, outputTokenSymbol) {
  if (outputTokenSymbol === "AUSD") {
    const iface = new ethers.utils.Interface(["function mint(address to, uint256 amount)"]);
    return iface.encodeFunctionData("mint", [wallet.address, amountBN]);
  } else {
    const hexAmount = amountBN.toHexString().replace("0x", "").padStart(64, "0");
    return "0x" + MINT_TEMPLATES[outputTokenSymbol].replace("{{amount}}", hexAmount);
  }
}
async function claimFaucets(wallet, axiosInstance) {
  const urls = [
    "https://app.x-network.io/maitrix-0g/faucet",
    "https://app.x-network.io/maitrix-faucet/faucet",
    "https://app.x-network.io/maitrix-usde/faucet",
    "https://app.x-network.io/maitrix-vana/faucet",
    "https://app.x-network.io/maitrix-lvl/faucet",
    "https://app.x-network.io/maitrix-virtual/faucet",
    "https://app.x-network.io/maitrix-usd1/faucet",
    "https://app.x-network.io/maitrix-ai16z/faucet"
  ];

  for (const url of urls) {
    try {
      const res = await axiosInstance.post(url, { address: wallet.address });
      const data = res.data;

      if (data.code === 200) {
        console.log(chalk.green(`✓ Claim OK: ${url}`));
        if (data.data?.txHash) {
          console.log(chalk.gray(`- TX Hash: ${data.data.txHash}`));
        }
      } else {
        console.log(chalk.yellow(` Claim bị giới hạn:`));
        console.log(chalk.gray(`- Phản hồi: ${JSON.stringify(data)}`));
      }

    } catch (e) {
      const errMsg = e.response?.data?.message || e.message;
      console.log(chalk.red(`X Claim lỗi: ${url} → ${errMsg}`));
    }

    await delay(1000);
  }
}


async function mintOperation(wallet, outputTokenSymbol, inputTokenSymbol, mintContractAddress) {
  logSubSection(`Mint ${outputTokenSymbol} từ ${inputTokenSymbol}`);
  const inputToken = TOKENS[inputTokenSymbol];
  const outputToken = TOKENS[outputTokenSymbol];
  const inputContract = new ethers.Contract(inputToken.address, ABI_ERC20, wallet);
  const balance = await inputContract.balanceOf(wallet.address);
  if (balance.isZero()) {
    logWarn(` Không có ${inputTokenSymbol} để mint.`);
    logEndSubSection(`Mint ${outputTokenSymbol}`, false);
    return false;
  }

  const amountToMint = balance.mul(99).div(100);
  const approved = await approveToken(wallet, inputToken, mintContractAddress, amountToMint, `mint ${outputTokenSymbol}`);
  if (!approved) return false;

  let data;
  try {
    data = encodeMintData(amountToMint, wallet, outputTokenSymbol);
  } catch (err) {
    logError(`X Encode lỗi: ${err.message}`);
    return false;
  }

  const tx = {
    to: mintContractAddress,
    data,
    gasLimit: ethers.BigNumber.from("500000"),
    gasPrice: await wallet.provider.getGasPrice()
  };

  try {
    const sentTx = await wallet.sendTransaction(tx);
    console.log(chalk.gray(`   - TX: ${sentTx.hash}`));
    await sentTx.wait(1);
    logSuccess(`✓ Mint ${outputTokenSymbol} thành công!`);
    await checkTokenBalance(wallet, outputToken, `sau khi mint`);
    return true;
  } catch (err) {
    logError(`X Lỗi mint ${outputTokenSymbol}: ${err.reason || err.message}`);
    return false;
  }
}
function generateMintCalldata(toAddress, amountBN) {
  const methodId = "0x40c10f19";
  const addressPadded = toAddress.replace("0x", "").padStart(64, "0");
  const amountHex = amountBN.toHexString().replace("0x", "").padStart(64, "0");
  return methodId + addressPadded + amountHex;
}

async function stakeOperation(wallet, tokenToStakeSymbol, stakeContractAddress) {
  logSubSection(`Proses Stake ${tokenToStakeSymbol}`);
  const tokenInfo = TOKENS[tokenToStakeSymbol];

  // Kiểm tra số dư token
  const balance = await checkTokenBalance(wallet, tokenInfo, `Stake ${tokenToStakeSymbol}`);
  if (balance.isZero()) {
    logWarn(`Saldo ${tokenToStakeSymbol} = 0, lewati staking.`);
    logEndSubSection(`Proses Stake ${tokenToStakeSymbol}`, false);
    return false;
  }

  // Approve token cho stake contract
  const approved = await approveToken(wallet, tokenInfo, stakeContractAddress, balance, `Stake ${tokenToStakeSymbol}`);
  if (!approved) {
    logEndSubSection(`Proses Stake ${tokenToStakeSymbol}`, false);
    return false;
  }

  logStep(`Melakukan staking ${ethers.utils.formatUnits(balance, tokenInfo.decimals)} ${tokenToStakeSymbol}...`);
  const spinner = ora(chalk.blue(`  Mempersiapkan tx stake ${tokenToStakeSymbol}...`)).start();

  try {
    const stakeContract = new ethers.Contract(stakeContractAddress, ABI_STAKE, wallet);
    const tx = await stakeContract.stake(balance, {
      gasLimit: ethers.utils.hexlify(500000),
      gasPrice: await wallet.provider.getGasPrice()
    });

    spinner.text = ` Staking (Tx: ${tx.hash})...`;
    await tx.wait(1);

    spinner.succeed(` Staking ${tokenToStakeSymbol} berhasil (Tx: ${tx.hash})`);
    logEndSubSection(`Proses Stake ${tokenToStakeSymbol}`);
    return true;
  } catch (err) {
    spinner.fail(`X Gagal staking ${tokenToStakeSymbol}: ${(err.reason || err.message).substring(0, 100)}`);
    logEndSubSection(`Proses Stake ${tokenToStakeSymbol}`, false);
    return false;
  }
}

async function mintAUSDFromATH(wallet) {
  const inputToken = TOKENS.ATH;
  const outputToken = TOKENS.AUSD;
  const mintContractAddress = CONTRACTS.mintAUSD;
  const amountToMint = ethers.utils.parseUnits("50", inputToken.decimals);
  const mintDataFixed = "0x1bf6318b000000000000000000000000000000000000000000000002b5e3af16b1880000";

  logSubSection("Mint AUSD từ ATH (vòng lặp)");

  let round = 1;
  let minted = false;

  while (true) {
    const balance = await checkTokenBalance(wallet, inputToken, `Mint vòng ${round}`);
    if (balance.lt(amountToMint)) {
      logWarn(`Số dư ATH không đủ để tiếp tục (còn ${ethers.utils.formatUnits(balance, inputToken.decimals)} ATH).`);
      break;
    }

    logStep(` Vòng mint ${round} - Dùng 50 ATH`);
    const approved = await approveToken(wallet, inputToken, mintContractAddress, amountToMint, `Mint vòng ${round}`);
    if (!approved) {
      logError(`X Approve thất bại ở vòng ${round}. Dừng.`);
      break;
    }
    const tx = {
      to: mintContractAddress,
      data: mintDataFixed,
      gasLimit: ethers.utils.hexlify(500000),
      gasPrice: await wallet.provider.getGasPrice(),
      value: ethers.BigNumber.from(0)
    };

    try {
      const transaction = await wallet.sendTransaction(tx);
      logDetail(`→ TX: ${transaction.hash}`);
      await transaction.wait();
      logSuccess(`Mint vòng ${round} thành công.`);
      minted = true;
    } catch (error) {
      logError(`X Mint vòng ${round} lỗi: ${error.reason || error.message}`);
      break;
    }

    round++;
    await delay(4000);
  }

  logEndSubSection("Mint AUSD từ ATH");
  return minted;
}

async function stakeToken(wallet, tokenSymbol, stakeAddress) {
  const token = TOKENS[tokenSymbol];
  const tokenContract = new ethers.Contract(token.address, ABI_ERC20, wallet);
  const bal = await tokenContract.balanceOf(wallet.address);
  if (bal.isZero()) return logWarn(`${tokenSymbol} không có gì để stake`);

  const approved = await approveToken(wallet, token, stakeAddress, bal, `stake ${tokenSymbol}`);
  if (!approved) return;

  const contract = new ethers.Contract(stakeAddress, ABI_STAKE, wallet);
  try {
    const tx = await contract.stake(bal);
    await tx.wait();
    console.log(chalk.green(`✓ Stake ${tokenSymbol} thành công! TX: ${tx.hash}`));
  } catch (e) {
    console.log(chalk.red(`X Stake ${tokenSymbol} lỗi: ${e.message}`));
  }
}
async function processWallet(wallet, axiosInstance, index) {
  console.log(chalk.blue.bold(`\n Ví ${index + 1}: ${wallet.address} `));

  await claimFaucets(wallet, axiosInstance);

  await mintAUSDFromATH(wallet);
  await delay(5000);
  await stakeOperation(wallet, "AUSD", CONTRACTS.stakeAUSD);

  if (await mintOperation(wallet, "OUSD", "OG", CONTRACTS.mintOUSD)) {
    await delay(2000);
    await stakeToken(wallet, "OUSD", CONTRACTS.stakeOUSD);
  }

  if (await mintOperation(wallet, "VANAUSD", "VANA", CONTRACTS.mintVANAUSD)) {
    await delay(2000);
    await stakeToken(wallet, "VANAUSD", CONTRACTS.stakeVANAUSD);
  }

  if (await mintOperation(wallet, "VUSD", "VIRTUAL", CONTRACTS.mintVUSD)) {
    await delay(2000);
    await stakeToken(wallet, "VUSD", CONTRACTS.stakeVUSD);
  }

  if (await mintOperation(wallet, "AZUSD", "AI16Z", CONTRACTS.mintAZUSD)) {
    await delay(2000);
    await stakeToken(wallet, "AZUSD", CONTRACTS.stakeAZUSD);
  }

  await stakeToken(wallet, "LVLUSD", CONTRACTS.stakeLVLUSD);
  await stakeToken(wallet, "USDe", CONTRACTS.stakeUSDe);
  await stakeToken(wallet, "USD1", CONTRACTS.stakeUSD1);
}

const MAX_CONCURRENT_WALLETS = 5; // Số luồng xử lý đồng thời

async function processWalletWithRetry(wallet, axiosInstance, index) {
  try {
    await processWallet(wallet, axiosInstance, index);
  } catch (e) {
    console.log(chalk.red(`Lỗi ví #${index + 1}: ${e.message}`));
  }
}

async function runWalletsInBatches(wallets, proxies) {
  for (let i = 0; i < wallets.length; i += MAX_CONCURRENT_WALLETS) {
    const batch = wallets.slice(i, i + MAX_CONCURRENT_WALLETS);
    const tasks = batch.map((privateKey, j) => {
      const proxy = proxies[i + j] || null;
      const { wallet, axiosInstance, proxy: proxyUsed } = createWalletWithProxy(privateKey, proxy);
      return processWalletWithRetry(wallet, axiosInstance, i + j);
    });
    await Promise.all(tasks);
  }
}

async function main() {
  const privateKeys = fs.readFileSync("private.txt", "utf8")
    .split("\n").map(l => l.trim()).filter(l => l.startsWith("0x") && l.length === 66);
  const proxies = fs.existsSync("proxy.txt")
    ? fs.readFileSync("proxy.txt", "utf8").split("\n").map(l => l.trim())
    : [];

  while (true) {
    console.log(chalk.green.bold("\nOk Chiến Nào"));
    await runWalletsInBatches(privateKeys, proxies);

    const hours = 24, seconds = hours * 60 * 60;
    for (let i = seconds; i >= 0; i--) {
      const h = Math.floor(i / 3600);
      const m = Math.floor((i % 3600) / 60);
      const s = i % 60;
      process.stdout.write(`\rĐợi ${h}h ${m}m ${s}s để chạy lại...`);
      await delay(1000);
    }
    console.log("\nOk Chiến Nào.");
  }
}


main();
