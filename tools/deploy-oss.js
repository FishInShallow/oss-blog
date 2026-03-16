const OSS = require('ali-oss');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf-8');
    envContent.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
            const [key, ...valueParts] = trimmed.split('=');
            if (key && valueParts.length > 0) {
                process.env[key.trim()] = valueParts.join('=').trim();
            }
        }
    });
}

const config = {
    accessKeyId: process.env.OSS_ACCESS_KEY_ID,
    accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET,
    bucket: process.env.OSS_BUCKET,
    region: process.env.OSS_REGION,
    endpoint: process.env.OSS_ENDPOINT || `oss-${process.env.OSS_REGION}.aliyuncs.com`
};

if (!config.accessKeyId || !config.accessKeySecret || !config.bucket || !config.region) {
    console.error('错误: 请设置 OSS_ACCESS_KEY_ID, OSS_ACCESS_KEY_SECRET, OSS_BUCKET, OSS_REGION');
    process.exit(1);
}

const client = new OSS({
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
    bucket: config.bucket,
    region: config.region,
    // 启用V4签名
    authorizationV4: true,
    // 使用内网访问域名
    endpoint: config.endpoint
});

const publicDir = path.join(__dirname, '../public');

async function deploy() {
    console.log('🚀 开始部署到阿里云 OSS...');
    console.log(`📁 Bucket: ${config.bucket}`);
    console.log(`🌍 Region: ${config.region}`);
    console.log('');

    // 读取 public 目录下的所有文件
    function getAllFiles(dirPath, arrayOfFiles) {
        const files = fs.readdirSync(dirPath);
        arrayOfFiles = arrayOfFiles || [];

        files.forEach(function (file) {
            if (fs.statSync(dirPath + '/' + file).isDirectory()) {
                arrayOfFiles = getAllFiles(dirPath + '/' + file, arrayOfFiles);
            } else {
                arrayOfFiles.push(path.join(dirPath, '/', file));
            }
        });

        return arrayOfFiles;
    }

    const files = getAllFiles(publicDir);
    console.log(`📊 发现 ${files.length} 个文件待上传`);
    console.log('');

    let successCount = 0;
    let failCount = 0;

    for (const file of files) {
        const relativePath = path.relative(publicDir, file);
        const ossPath = relativePath.replace(/\\/g, '/'); // Windows 路径兼容

        try {
            await client.put(ossPath, file);
            successCount++;
            console.log(`✅ 上传成功: ${ossPath}`);
        } catch (error) {
            failCount++;
            console.error(`❌ 上传失败: ${ossPath} - ${error.message}`);
        }
    }

    console.log('');
    console.log('========== 部署完成 ==========');
    console.log(`✅ 成功: ${successCount} 个文件`);
    console.log(`❌ 失败: ${failCount} 个文件`);
    console.log('==============================');

    if (failCount > 0) {
        process.exit(1);
    }
}

deploy();