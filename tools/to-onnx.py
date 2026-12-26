"""Turns PhysNet v3 of the CRVSE project into model/physnet-v3.onnx, a form that browsers can run.

    python tools/to-onnx.py <folder of the CRVSE project> model/physnet-v3.onnx

Run it with that project's own Python and the package onnx (1.24.0 made the file that is here), and only when the
network itself has changed. In goes a stretch of small face pictures, out comes the pulse wave, as in the Python app.
"""
import sys

sys.path.insert(0, sys.argv[1])
import numpy as np
import onnx
import torch
from app.live_vitals.config import CLIP_LEN, PHYSNET_V3_CKPT
from app.live_vitals.models.architectures.physnet import PhysNet
from onnx import TensorProto, helper, numpy_helper

net = PhysNet(frames=CLIP_LEN)
net.load_state_dict(torch.load(PHYSNET_V3_CKPT, weights_only=True))
net.eval()
steps, constants = [], []


def new_name(kind):
    return f"{kind.lower()}{len(steps) + len(constants) + 1}"


def constant(values):
    constants.append(numpy_helper.from_array(np.ascontiguousarray(values), new_name("c")))
    return constants[-1].name


def step(kind, *inputs, **settings):
    steps.append(helper.make_node(kind, list(inputs), [new_name(kind)], **settings))
    return steps[-1].output[0]


def weights(convolution, normalisation, output_axis):
    """The weights of a convolution that also does the work of the normalisation after it."""
    scale = (normalisation.weight / torch.sqrt(normalisation.running_var + normalisation.eps)).detach()
    shape = [1] * convolution.weight.ndim
    shape[output_axis] = -1
    bias = (convolution.bias.detach() - normalisation.running_mean) * scale + normalisation.bias.detach()
    return constant((convolution.weight.detach() * scale.view(shape)).numpy()), constant(bias.numpy())


# The blocks after which the pictures shrink, and by how much in time, height and width.
shrink = {0: [1, 2, 2], 2: [2, 2, 2], 4: [2, 2, 2], 6: [1, 2, 2]}
at = "clip"
for i, block in enumerate([net.b1, net.b2, net.b3, net.b4, net.b5, net.b6, net.b7, net.b8, net.b9]):
    size = list(block[0].weight.shape[2:])
    at = step("Conv", at, *weights(block[0], block[1], 0), kernel_shape=size, pads=[side // 2 for side in size] * 2)
    at = step("Relu", at)
    if i in shrink:
        at = step("MaxPool", at, kernel_shape=shrink[i], strides=shrink[i])
for up in [net.up1, net.up2]:
    at = step("ConvTranspose", at, *weights(up[0], up[1], 1),
              kernel_shape=[4, 1, 1], strides=[2, 1, 1], pads=[1, 0, 0, 1, 0, 0])
    at = step("Elu", at)
at = step("ReduceMean", at, constant(np.int64([3, 4])), keepdims=1)
last = [constant(net.out.weight.detach().numpy()), constant(net.out.bias.detach().numpy())]
at = step("Conv", at, *last, kernel_shape=[1, 1, 1])
step("Reshape", at, constant(np.int64([1, CLIP_LEN])))
steps[-1].output[0] = "bvp"

clip = helper.make_tensor_value_info("clip", TensorProto.FLOAT, [1, 3, CLIP_LEN, 72, 72])
bvp = helper.make_tensor_value_info("bvp", TensorProto.FLOAT, [1, CLIP_LEN])
graph = helper.make_graph(steps, "physnet_v3", [clip], [bvp], constants)
model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 18)], producer_name="crvse")
model.ir_version = 9
onnx.checker.check_model(model, full_check=True)
onnx.save(model, sys.argv[2])
