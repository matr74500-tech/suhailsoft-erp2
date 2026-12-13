import json
import os
import pathlib
import sys
import boto3

folder = pathlib.Path(sys.argv[1])
client = boto3.client('s3', endpoint_url=os.environ['SUPABASE_S3_ENDPOINT'], region_name=os.environ['AWS_REGION'])
buckets = [bucket['Name'] for bucket in client.list_buckets()['Buckets']]
if 'product-images' not in buckets:
    raise RuntimeError('Required product-images bucket is missing')
objects = []
for bucket in buckets:
    for page in client.get_paginator('list_objects_v2').paginate(Bucket=bucket):
        for item in page.get('Contents', []):
            name = 'file-%d' % len(objects)
            path = folder / name
            client.download_file(bucket, item['Key'], str(path))
            if path.stat().st_size != item['Size']:
                raise RuntimeError('Incomplete storage object')
            objects.append(dict(bucket=bucket, key=item['Key'], file=name))
(folder / 'storage.json').write_text(json.dumps(dict(buckets=buckets, objects=objects)))
